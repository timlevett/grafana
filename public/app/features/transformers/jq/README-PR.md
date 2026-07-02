# jq transformation

Adds a new **jq** data transformation that lets users reshape panel data with a
[jq](https://jqlang.org/) program, evaluated entirely in the browser by a small,
self-contained interpreter — no `eval`, no external jq/WASM dependency.

## What it does

- Registers a new transformer (`DataTransformerID.jq`) under the **Reformat**
  category, alongside "Extract fields", etc.
- Each data frame is converted to an **array of row objects** (keyed by field
  display name). That array is the input (`.`) to the user's jq program.
- The program's output stream is rebuilt into a new data frame.
- Frames are processed **independently**. A program that throws a `JqError`
  (bad syntax, type error) leaves that frame **unchanged** — a half-typed query
  never blows away the panel.
- The identity program `.` (the default) is a no-op fast path; data passes
  through untouched.

### Examples

| Program | Effect |
| --- | --- |
| `.` | pass-through (default) |
| `map(select(.value > 10))` | keep rows where `value > 10` |
| `sort_by(.time)` | sort rows by the `time` field |
| `group_by(.host) \| map({host: .[0].host, count: length})` | aggregate |

## Why a custom engine

Full jq is a large language and shipping the reference implementation (C/WASM)
is heavy. This implements a **documented subset** sufficient for tabular
reshaping, as a pure tree-walking interpreter over plain JSON values. Security
properties come for free: there is no dynamic code execution, recursion is
depth-capped (`MAX_DEPTH = 5000`), and regex flags are sanitized before any
`RegExp` is built.

## Files

### Registration (3 modified files)

| File | Change |
| --- | --- |
| `packages/grafana-data/.../transformers/ids.ts` | add `jq = 'jq'` to `DataTransformerID` |
| `public/app/features/transformers/standardTransformers.tsx` | lazy registry entry (editor + transformation, `defaultOptions: { query: '.' }`) |
| `public/locales/en-US/grafana.json` | i18n strings (name, description, editor labels) |

### New code (`public/app/features/transformers/jq/`)

| File | Role |
| --- | --- |
| `jqTransformer.ts` | the `SynchronousDataTransformerInfo`; frame ⇄ rows conversion |
| `JqTransformerEditor.tsx` | React editor — textarea, validates on blur, only commits valid queries |
| `engine/index.ts` | public API: `runJq()` (cached compile + eval) and `validateJq()` |
| `engine/lexer.ts` | `tokenize()` — source → tokens (strings w/ `\(...)` interpolation, comments) |
| `engine/parser.ts` | `parse()` — tokens → AST via recursive-descent w/ operator precedence |
| `engine/interpreter.ts` | `evaluate()` — tree-walking eval; builtins; jq total ordering |
| `engine/types.ts` | `Node` AST union, `Token`, `JqError` |

## How it works (technical)

### Data flow

```mermaid
flowchart TD
    subgraph Panel["Panel query result"]
        DF["DataFrame[]"]
    end

    DF --> OP["jqTransformer.operator (rxjs map)"]
    OP --> FAST{"query === '.' ?"}
    FAST -->|yes| PASS["return frames unchanged"]
    FAST -->|no| LOOP["for each frame: applyJq(frame, query)"]

    subgraph applyJq["applyJq (per frame)"]
        F2R["frameToRows: fields → array of row objects<br/>keyed by getFieldDisplayName"]
        RUN["runJq(query, rows)"]
        NORM["normalizeOutputs: flatten streams,<br/>wrap scalars as { value }"]
        ORDER["orderedFieldNames: union of keys,<br/>first-seen order"]
        BUILD["arrayToDataFrame → new DataFrame<br/>(carry over refId + name)"]
        F2R --> RUN --> NORM --> ORDER --> BUILD
    end

    LOOP --> applyJq
    RUN -.->|throws JqError| KEEP["return original frame (unchanged)"]
    applyJq --> OUT["transformed DataFrame[]"]
    PASS --> OUT
```

### Engine pipeline

```mermaid
flowchart LR
    SRC["jq program<br/>(string)"] --> LEX["lexer.tokenize()"]
    LEX --> TOK["Token[]"]
    TOK --> PAR["parser.parse()<br/>recursive descent"]
    PAR --> AST["Node (AST)"]
    AST --> CACHE[("programCache<br/>Map string→Node")]
    CACHE --> EVAL["interpreter.evaluate(ast, input)"]
    INPUT["input JSON<br/>(array of rows)"] --> EVAL
    EVAL --> STREAM["unknown[]<br/>(output stream)"]

    PAR -.->|invalid syntax| ERR["throw JqError"]
    EVAL -.->|type / runtime error| ERR
```

The parser encodes jq precedence as a ladder of methods, loosest binding first:

```
pipe  |   →  comma  ,   →  alternative //   →  or   →  and
      →  comparison (== != < <= > >=)  →  additive (+ -)
      →  multiplicative (* / %)  →  unary (-)  →  postfix (.field [i] [] [a:b])
      →  primary (literals, (), [], {}, funcs, .)
```

### Evaluation model — streams

jq is stream-oriented: every expression maps one input to **zero or more**
outputs. The interpreter models this directly — `evalNode` returns `unknown[]`,
and composition uses `flatMap`:

- **Pipe** `a | b` — `evalNode(left).flatMap(v => evalNode(right, v))`
- **Comma** `a, b` — concatenate both output streams
- **Iterate** `.[]` — expand array/object into stream elements
- **`select(f)`** — return `[input]` if `f` is truthy, else `[]` (a filter)
- **Alternative** `a // b` — `b` only if `a` yields no truthy value (errors in
  `a` are swallowed via `tryEval`)

### Supported subset

- **Paths:** `.`, `.foo`, `."x"`, `.a.b`, `[i]`, negative index, `[a:b]` slices,
  `[]` iterate, `..` recurse, optional `?`
- **Construction:** `{...}` objects (shorthand, computed `(k):`, string keys),
  `[...]` arrays, `"...\(expr)..."` string interpolation
- **Operators:** `+ - * / %`, `== != < <= > >=`, `and or not`, `//`
- **Builtins:** `length keys keys_unsorted values type tostring tonumber
  ascii_downcase ascii_upcase floor ceil round reverse sort unique add min max
  flatten any all empty` (arity 0); `map select has in contains sort_by group_by
  flatten test range` (arity 1+)

Value semantics match jq: `+`/`-` overloads (numbers, strings, arrays, objects),
null-tolerant field access, and a **total ordering** across all JSON types
(`null < bool < number < string < array < object`) used by `sort`, `unique`,
`group_by`, and comparisons.

## Security notes (OWASP-relevant)

- **No code execution.** Pure interpreter over JSON; there is no `eval`,
  `Function`, or template evaluation. Untrusted query text can only drive the
  documented AST.
- **DoS bounds.** Recursion is capped at `MAX_DEPTH = 5000` (`JqError` on
  exceed). Modulo/divide by zero throw rather than producing `NaN`/`Infinity`.
- **Regex.** `test()` sanitizes flags to `[gimsuy]` before constructing
  `RegExp`; invalid patterns throw `JqError` instead of leaking.
- **Fail-closed rendering.** Any `JqError` during a frame's transform returns
  the original frame, so a malformed query degrades to pass-through, never to
  empty/corrupt data.
- **Compile caching.** Parsed ASTs are memoized (`programCache`,
  `interpCache`) so repeated renders don't re-parse.

## Tests

- `engine/interpreter.test.ts` — engine behavior (paths, operators, builtins,
  streams, error cases)
- `jqTransformer.test.ts` — frame → rows → frame round-trip, pass-through
  default, error leaves frame unchanged

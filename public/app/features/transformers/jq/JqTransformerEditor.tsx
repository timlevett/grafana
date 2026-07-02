import { memo, useState, type FocusEvent, type FormEvent } from 'react';

import { type TransformerUIProps } from '@grafana/data';
import { t, Trans } from '@grafana/i18n';
import { Field, TextArea, TextLink } from '@grafana/ui';

import { validateJq } from './engine';
import { DEFAULT_JQ_QUERY, type JqTransformerOptions } from './jqTransformer';

export const JqTransformerEditor = memo(function JqTransformerEditor({
  options,
  onChange,
}: TransformerUIProps<JqTransformerOptions>) {
  const [query, setQuery] = useState(options.query ?? DEFAULT_JQ_QUERY);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (e: FormEvent<HTMLTextAreaElement>) => {
    setQuery(e.currentTarget.value);
  };

  const handleBlur = (e: FocusEvent<HTMLTextAreaElement>) => {
    const value = e.currentTarget.value;
    const validationError = value.trim() ? validateJq(value) : null;
    setError(validationError);
    if (!validationError) {
      onChange({ ...options, query: value });
    }
  };

  return (
    <Field
      noMargin
      label={t('transformers.jq-transformer-editor.label-query', 'Query')}
      invalid={Boolean(error)}
      error={error ?? undefined}
      description={
        <Trans i18nKey="transformers.jq-transformer-editor.query-description">
          Rows from each frame are passed as an array to a{' '}
          <TextLink href="https://jqlang.org/" external>
            jq
          </TextLink>{' '}
          program. A documented subset of jq is supported.
        </Trans>
      }
    >
      <TextArea
        value={query}
        onChange={handleChange}
        onBlur={handleBlur}
        rows={4}
        placeholder={t('transformers.jq-transformer-editor.placeholder-query', 'e.g. map(select(.value > 10))')}
        style={{ fontFamily: 'monospace' }}
      />
    </Field>
  );
});

package validation

import (
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/grafana/grafana-plugin-sdk-go/backend/gtime"
	"github.com/grafana/grafana/pkg/services/publicdashboards/internal/models"
	"github.com/grafana/grafana/pkg/util"
)

// timeRangeLimitTolerance allows for small differences between when a client
// resolved a relative limit and when the server evaluates it.
const timeRangeLimitTolerance = time.Minute

func ValidatePublicDashboard(dto *models.SavePublicDashboardDTO) error {
	// if it is empty we override it in the service with public for retro compatibility
	if dto.PublicDashboard.Share != "" && !IsValidShareType(dto.PublicDashboard.Share) {
		return models.ErrInvalidShareType.Errorf("ValidateSavePublicDashboard: invalid share type")
	}

	if err := ValidateTimeRangeLimit(dto.PublicDashboard.TimeRangeLimit); err != nil {
		return err
	}

	return nil
}

// ValidateTimeRangeLimit checks that an optional time range limit has both a
// from and a to, that both parse as Grafana time strings (relative or exact),
// and that from is before to. A nil limit means no limit. An empty limit
// (both fields blank) means the limit should be cleared.
func ValidateTimeRangeLimit(limit *models.TimeRangeLimit) error {
	if limit == nil {
		return nil
	}

	if limit.From == "" && limit.To == "" {
		return nil
	}

	if limit.From == "" || limit.To == "" {
		return models.ErrInvalidTimeRangeLimit.Errorf("ValidateTimeRangeLimit: both from and to are required")
	}

	timeRange := gtime.NewTimeRange(limit.From, limit.To)

	from, err := timeRange.ParseFrom()
	if err != nil {
		return models.ErrInvalidTimeRangeLimit.Errorf("ValidateTimeRangeLimit: from is invalid")
	}

	to, err := timeRange.ParseTo()
	if err != nil {
		return models.ErrInvalidTimeRangeLimit.Errorf("ValidateTimeRangeLimit: to is invalid")
	}

	if !from.Before(to) {
		return models.ErrInvalidTimeRangeLimit.Errorf("ValidateTimeRangeLimit: from must be before to")
	}

	return nil
}

func ValidateQueryPublicDashboardRequest(req models.PublicDashboardQueryDTO, pd *models.PublicDashboard) error {
	if req.IntervalMs < 0 {
		return models.ErrInvalidInterval.Errorf("ValidateQueryPublicDashboardRequest: intervalMS should be greater than 0")
	}

	if req.MaxDataPoints < 0 {
		return models.ErrInvalidMaxDataPoints.Errorf("ValidateQueryPublicDashboardRequest: maxDataPoints should be greater than 0")
	}

	if pd.TimeSelectionEnabled {
		timeRange := gtime.NewTimeRange(req.TimeRange.From, req.TimeRange.To)

		timezone := time.UTC
		if req.TimeRange.Timezone != "" {
			if userTimezone, err := time.LoadLocation(req.TimeRange.Timezone); err == nil {
				timezone = userTimezone
			}
		}

		from, err := timeRange.ParseFrom(gtime.WithLocation(timezone))
		if err != nil {
			return models.ErrInvalidTimeRange.Errorf("ValidateQueryPublicDashboardRequest: time range from is invalid")
		}
		to, err := timeRange.ParseTo(gtime.WithLocation(timezone))
		if err != nil {
			return models.ErrInvalidTimeRange.Errorf("ValidateQueryPublicDashboardRequest: time range to is invalid")
		}

		if err := ValidateQueryTimeRangeWithinLimit(from, to, pd, timezone); err != nil {
			return err
		}
	}

	return nil
}

// ValidateQueryTimeRangeWithinLimit returns an error when the requested range
// falls outside the public dashboard's configured time range limit. Only small
// differences (up to timeRangeLimitTolerance) are allowed so that relative
// limits keep working across client and server clock skew.
func ValidateQueryTimeRangeWithinLimit(from, to time.Time, pd *models.PublicDashboard, timezone *time.Location) error {
	if pd == nil || !pd.TimeSelectionEnabled || pd.TimeRangeLimit == nil {
		return nil
	}

	limitFrom, limitTo, ok := resolveTimeRangeLimit(pd.TimeRangeLimit, timezone)
	if !ok {
		return nil
	}

	if from.Before(limitFrom.Add(-timeRangeLimitTolerance)) || to.After(limitTo.Add(timeRangeLimitTolerance)) {
		return models.ErrTimeRangeExceedsLimit.Errorf("ValidateQueryTimeRangeWithinLimit: requested time range is outside the allowed time range")
	}

	return nil
}

func resolveTimeRangeLimit(limit *models.TimeRangeLimit, timezone *time.Location) (time.Time, time.Time, bool) {
	if limit == nil || limit.From == "" || limit.To == "" {
		return time.Time{}, time.Time{}, false
	}

	timeRange := gtime.NewTimeRange(limit.From, limit.To)

	from, err := timeRange.ParseFrom(gtime.WithLocation(timezone))
	if err != nil {
		return time.Time{}, time.Time{}, false
	}
	to, err := timeRange.ParseTo(gtime.WithLocation(timezone))
	if err != nil {
		return time.Time{}, time.Time{}, false
	}

	return from, to, true
}

// IsValidAccessToken asserts that an accessToken is a valid uuid
func IsValidAccessToken(token string) bool {
	_, err := uuid.Parse(token)
	return err == nil
}

// IsValidShortUID checks that the uid is not blank and contains valid
// characters. Wraps utils.IsValidShortUID
func IsValidShortUID(uid string) bool {
	return uid != "" && util.IsValidShortUID(uid)
}

func IsValidShareType(shareType models.ShareType) bool {
	return slices.Contains(models.ValidShareTypes, shareType)
}

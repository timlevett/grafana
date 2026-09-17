package validation

import (
	"testing"
	"time"

	"github.com/grafana/grafana/pkg/services/publicdashboards/internal/models"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidatePublicDashboard(t *testing.T) {
	t.Run("Returns no error when valid shareType value is received", func(t *testing.T) {
		dto := &models.SavePublicDashboardDTO{DashboardUid: "abc123", UserId: 1, PublicDashboard: &models.PublicDashboardDTO{Share: models.EmailShareType}}

		err := ValidatePublicDashboard(dto)
		require.NoError(t, err)
	})

	t.Run("Returns error when invalid shareType value", func(t *testing.T) {
		dto := &models.SavePublicDashboardDTO{DashboardUid: "abc123", UserId: 1, PublicDashboard: &models.PublicDashboardDTO{Share: "invalid"}}

		err := ValidatePublicDashboard(dto)
		require.Error(t, err)
	})

	t.Run("Returns error when time range limit is invalid", func(t *testing.T) {
		dto := &models.SavePublicDashboardDTO{
			DashboardUid: "abc123",
			UserId:       1,
			PublicDashboard: &models.PublicDashboardDTO{
				TimeRangeLimit: &models.TimeRangeLimit{From: "now", To: "now-1h"},
			},
		}

		err := ValidatePublicDashboard(dto)
		require.Error(t, err)
	})
}

func TestValidateTimeRangeLimit(t *testing.T) {
	tests := []struct {
		name    string
		limit   *models.TimeRangeLimit
		wantErr bool
	}{
		{name: "nil limit is allowed", limit: nil, wantErr: false},
		{name: "empty limit is allowed and means no limit", limit: &models.TimeRangeLimit{}, wantErr: false},
		{name: "relative from and to is allowed", limit: &models.TimeRangeLimit{From: "now-30d", To: "now"}, wantErr: false},
		{name: "exact from and to is allowed", limit: &models.TimeRangeLimit{From: "1622560000000", To: "1622650000000"}, wantErr: false},
		{name: "missing to is rejected", limit: &models.TimeRangeLimit{From: "now-30d"}, wantErr: true},
		{name: "missing from is rejected", limit: &models.TimeRangeLimit{To: "now"}, wantErr: true},
		{name: "unparseable from is rejected", limit: &models.TimeRangeLimit{From: "not-a-time", To: "now"}, wantErr: true},
		{name: "from after to is rejected", limit: &models.TimeRangeLimit{From: "now", To: "now-1h"}, wantErr: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := ValidateTimeRangeLimit(tt.limit)
			if tt.wantErr {
				require.Error(t, err)
				assert.True(t, models.ErrInvalidTimeRangeLimit.Is(err))
				return
			}
			require.NoError(t, err)
		})
	}
}

func TestValidateQueryPublicDashboardRequest(t *testing.T) {
	type args struct {
		req models.PublicDashboardQueryDTO
		pd  *models.PublicDashboard
	}
	tests := []struct {
		name    string
		args    args
		wantErr bool
	}{
		{
			name: "Returns no error when input is valid",
			args: args{
				req: models.PublicDashboardQueryDTO{
					IntervalMs:    1000,
					MaxDataPoints: 1000,
					TimeRange: models.TimeRangeDTO{
						From: "now-1h",
						To:   "now",
					},
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: true,
				},
			},
			wantErr: false,
		},
		{
			name: "Returns no error when input is valid and time selection is disabled",
			args: args{
				req: models.PublicDashboardQueryDTO{
					IntervalMs:    1000,
					MaxDataPoints: 1000,
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: false,
				},
			},
			wantErr: false,
		},
		{
			name: "Returns validation error when intervalMs is less than 0",
			args: args{
				req: models.PublicDashboardQueryDTO{
					IntervalMs: -1,
				},
				pd: &models.PublicDashboard{},
			},
			wantErr: true,
		},
		{
			name: "Returns validation error when maxDataPoints is less than 0",
			args: args{
				req: models.PublicDashboardQueryDTO{
					MaxDataPoints: -1,
				},
				pd: &models.PublicDashboard{},
			},
			wantErr: true,
		},
		{
			name: "Returns validation error when time range from is invalid",
			args: args{
				req: models.PublicDashboardQueryDTO{
					TimeRange: models.TimeRangeDTO{
						From: "invalid",
						To:   "1622560000000",
					},
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: true,
				},
			},
			wantErr: true,
		},
		{
			name: "Returns validation error when time range to is invalid",
			args: args{
				req: models.PublicDashboardQueryDTO{
					TimeRange: models.TimeRangeDTO{
						From: "1622560000000",
						To:   "invalid",
					},
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: true,
				},
			},
			wantErr: true,
		},
		{
			name: "Returns no error when the time range is within the limit",
			args: args{
				req: models.PublicDashboardQueryDTO{
					TimeRange: models.TimeRangeDTO{
						From: "now-1h",
						To:   "now",
					},
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: true,
					TimeRangeLimit:       &models.TimeRangeLimit{From: "now-3h", To: "now"},
				},
			},
			wantErr: false,
		},
		{
			name: "Returns validation error when the time range exceeds the limit",
			args: args{
				req: models.PublicDashboardQueryDTO{
					TimeRange: models.TimeRangeDTO{
						From: "now-30d",
						To:   "now",
					},
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: true,
					TimeRangeLimit:       &models.TimeRangeLimit{From: "now-3h", To: "now"},
				},
			},
			wantErr: true,
		},
		{
			name: "Returns validation error when time range from or to is blank",
			args: args{
				req: models.PublicDashboardQueryDTO{
					TimeRange: models.TimeRangeDTO{
						From: "",
						To:   "",
					},
				},
				pd: &models.PublicDashboard{
					TimeSelectionEnabled: true,
				},
			},
			wantErr: true,
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := ValidateQueryPublicDashboardRequest(tt.args.req, tt.args.pd); (err != nil) != tt.wantErr {
				t.Errorf("ValidateQueryPublicDashboardRequest() error = %v, wantErr %v", err, tt.wantErr)
			}
		})
	}
}

func TestValidateQueryTimeRangeWithinLimit(t *testing.T) {
	limit := &models.TimeRangeLimit{From: "now-3h", To: "now"}
	enabled := &models.PublicDashboard{TimeSelectionEnabled: true, TimeRangeLimit: limit}

	t.Run("allows a range inside the limit", func(t *testing.T) {
		require.NoError(t, ValidateQueryTimeRangeWithinLimit(time.Now().Add(-time.Hour), time.Now(), enabled, time.UTC))
	})

	t.Run("allows small clock skew", func(t *testing.T) {
		from := time.Now().Add(-3*time.Hour - 30*time.Second)
		require.NoError(t, ValidateQueryTimeRangeWithinLimit(from, time.Now(), enabled, time.UTC))
	})

	t.Run("rejects a wider range", func(t *testing.T) {
		err := ValidateQueryTimeRangeWithinLimit(time.Now().Add(-24*time.Hour), time.Now(), enabled, time.UTC)
		require.Error(t, err)
		assert.True(t, models.ErrTimeRangeExceedsLimit.Is(err))
	})

	t.Run("rejects a range that ends after the limit", func(t *testing.T) {
		err := ValidateQueryTimeRangeWithinLimit(time.Now().Add(-time.Hour), time.Now().Add(24*time.Hour), enabled, time.UTC)
		require.Error(t, err)
		assert.True(t, models.ErrTimeRangeExceedsLimit.Is(err))
	})

	t.Run("does not apply when time selection is disabled", func(t *testing.T) {
		disabled := &models.PublicDashboard{TimeSelectionEnabled: false, TimeRangeLimit: limit}
		require.NoError(t, ValidateQueryTimeRangeWithinLimit(time.Now().Add(-24*time.Hour), time.Now(), disabled, time.UTC))
	})

	t.Run("does not apply without a limit", func(t *testing.T) {
		noLimit := &models.PublicDashboard{TimeSelectionEnabled: true}
		require.NoError(t, ValidateQueryTimeRangeWithinLimit(time.Now().Add(-24*time.Hour), time.Now(), noLimit, time.UTC))
	})
}

func TestValidAccessToken(t *testing.T) {
	t.Run("true", func(t *testing.T) {
		uuid := "da82510c2aa64d78a2e87fef36c58e89"
		assert.True(t, IsValidAccessToken(uuid))
	})

	t.Run("false when blank", func(t *testing.T) {
		assert.False(t, IsValidAccessToken(""))
	})

	t.Run("false when can't be parsed by uuid lib", func(t *testing.T) {
		// too long
		assert.False(t, IsValidAccessToken("0123456789012345678901234567890123456789"))
	})
}

// we just check base cases since this wraps utils.IsValidShortUID which has
// test coverage
func TestValidUid(t *testing.T) {
	t.Run("true", func(t *testing.T) {
		assert.True(t, IsValidShortUID("afqrz7jZZ"))
	})

	t.Run("false when blank", func(t *testing.T) {
		assert.False(t, IsValidShortUID(""))
	})

	t.Run("false when invalid chars", func(t *testing.T) {
		assert.False(t, IsValidShortUID("afqrz7j%%"))
	})
}

import { SetMetadata } from '@nestjs/common';
import { FeatureKey } from '@gastromanager/shared-types';

export const REQUIRE_FEATURE_KEY = 'requireFeature';
export const RequireFeature = (feature: FeatureKey) => SetMetadata(REQUIRE_FEATURE_KEY, feature);

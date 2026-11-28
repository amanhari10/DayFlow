import { NutritionProfile } from '../types';

const ACTIVITY_MULTIPLIERS: Record<NutritionProfile['activityLevel'], number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export function calculateDailyCalorieTarget(profile?: NutritionProfile): number | null {
  if (!profile) return null;

  const bmr =
    10 * profile.currentWeightKg +
    6.25 * profile.heightCm -
    5 * profile.age +
    (profile.sex === 'male' ? 5 : -161);
  const maintenanceCalories = bmr * ACTIVITY_MULTIPLIERS[profile.activityLevel];
  const goalAdjustment = profile.goal === 'lose' ? -500 : profile.goal === 'gain' ? 300 : 0;

  return Math.round(maintenanceCalories + goalAdjustment);
}

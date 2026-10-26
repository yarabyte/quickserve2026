import { isCourierApp } from "@/lib/appVariant";

export function authRoutes() {
  if (isCourierApp) {
    return {
      onboarding: "/(courier)/onboarding" as const,
      login: "/(courier)/auth/login" as const,
      signup: "/(courier)/auth/signup" as const,
      verifyOtp: "/(courier)/auth/verify-otp" as const,
      forgotPassword: "/(courier)/auth/forgot-password" as const,
      resetConfirm: "/(courier)/auth/reset-confirm" as const,
    };
  }
  return {
    onboarding: "/(customer)/onboarding" as const,
    login: "/(customer)/auth/login" as const,
    signup: "/(customer)/auth/signup" as const,
    verifyOtp: "/(customer)/auth/verify-otp" as const,
    forgotPassword: "/(customer)/auth/forgot-password" as const,
    resetConfirm: "/(customer)/auth/reset-confirm" as const,
  };
}

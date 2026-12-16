import { Redirect, usePathname, useRouter, useSegments } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { routeForRole, useAuth } from "@/context/AuthContext";
import { isCourierApp } from "@/lib/appVariant";
import { authRoutes } from "@/lib/auth/appRoutes";
import { roleAllowedInApp, type AuthRole } from "@/lib/auth/tokenStorage";

const PUBLIC_SEGMENTS = new Set([
  "index",
  "onboarding",
  "login",
  "signup",
  "forgot-password",
  "verify-otp",
  "reset-confirm",
  "wrong-app",
]);

function isPublicPath(segments: string[]): boolean {
  if (segments.length === 0) return true;
  return segments.some((s) => PUBLIC_SEGMENTS.has(s));
}

function isForeignAppPath(segments: string[]): boolean {
  if (isCourierApp) {
    return (
      segments.includes("(customer)") || segments.includes("restaurant-pending")
    );
  }
  return segments.includes("(courier)");
}

/**
 * Redirects unauthenticated users away from protected areas,
 * and authenticated users away from auth screens toward their role home.
 */
export function AuthSessionGate({ children }: { children: React.ReactNode }) {
  const { session, bootstrapping } = useAuth();
  const segments = useSegments();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (bootstrapping) return;

    const publicRoute = isPublicPath(segments as string[]);
    const loginHref = authRoutes().login;

    if (!session) {
      if (isForeignAppPath(segments as string[])) {
        router.replace(authRoutes().onboarding as never);
        return;
      }
      if (!publicRoute) {
        router.replace(loginHref as never);
      }
      return;
    }

    if (!roleAllowedInApp(session.role) && !pathname.includes("wrong-app")) {
      router.replace("/wrong-app" as never);
      return;
    }

    if (isForeignAppPath(segments as string[])) {
      router.replace(routeForRole(session.role) as never);
      return;
    }

    if (
      publicRoute &&
      !pathname.includes("verify-otp") &&
      !pathname.includes("reset-confirm") &&
      !pathname.includes("wrong-app")
    ) {
      router.replace(routeForRole(session.role) as never);
    }
  }, [bootstrapping, session, segments, pathname, router]);

  if (bootstrapping) {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Chargement"
        accessibilityState={{ busy: true }}
        className={`flex-1 items-center justify-center ${
          isCourierApp ? "bg-night-bg" : "bg-cream-bg"
        }`}
      >
        <ActivityIndicator color="#EE5A24" size="large" />
      </View>
    );
  }

  return <>{children}</>;
}

/** Hard gate for a specific role (courier stack, restaurant console). */
export function RequireRole({
  role,
  children,
}: {
  role: AuthRole | AuthRole[];
  children: React.ReactNode;
}) {
  const { session, bootstrapping } = useAuth();
  const allowed = Array.isArray(role) ? role : [role];

  if (bootstrapping) {
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Chargement"
        accessibilityState={{ busy: true }}
        className={`flex-1 items-center justify-center ${
          isCourierApp ? "bg-night-bg" : "bg-cream-bg"
        }`}
      >
        <ActivityIndicator color="#EE5A24" size="large" />
      </View>
    );
  }

  if (!session) {
    return <Redirect href={authRoutes().login as never} />;
  }

  if (!allowed.includes(session.role) || !roleAllowedInApp(session.role)) {
    return <Redirect href={routeForRole(session.role) as never} />;
  }

  return <>{children}</>;
}

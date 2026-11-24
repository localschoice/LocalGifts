import { Bell, MapPin, Clock } from "lucide-react";

// Notification preference types for onboarding step 5 (and, later, a Settings
// notification-preferences page). No backend endpoint yet — see
// hooks/useOnboarding.js for the onboarding_completed contract; these values
// aren't persisted until that endpoint exists.
export const NOTIFICATION_TYPES = [
  {
    key: "new_benefits",
    icon: Bell,
    color: "green",
    title: "New Benefits",
    desc: "Be the first to know about new member Benefits.",
  },
  {
    key: "new_locations",
    icon: MapPin,
    color: "blue",
    title: "New Locations",
    desc: "Get notified when new local places join.",
  },
  {
    key: "expiring_benefits",
    icon: Clock,
    color: "purple",
    title: "Limited-time or expiring Benefits",
    desc: "Don't miss Benefits that are temporary or ending soon.",
  },
];

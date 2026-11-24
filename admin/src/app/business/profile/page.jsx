"use client";

import { Loader2 } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useLocationProfile } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import LocationProfileEditor from "@/components/business/LocationProfileEditor";

export default function BusinessProfilePage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data: location, isLoading } = useLocationProfile(selectedLocationId);

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Profile" description="Manage public Location information" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar to manage its profile.</p>
      </>
    );
  }

  if (isLoading) {
    return (
      <>
        <PageHeader title="Profile" description="Manage public Location information" />
        <div className="flex items-center justify-center p-16">
          <Loader2 className="animate-spin text-muted-fg" size={24} />
        </div>
      </>
    );
  }

  return <LocationProfileEditor locationId={selectedLocationId} location={location} />;
}

"use client";

import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import PageHeader from "@/components/admin/PageHeader";
import LgGiftEditor from "@/components/business/LgGiftEditor";

export default function CreateLgGiftPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Create Gift" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar first.</p>
      </>
    );
  }

  return <LgGiftEditor mode="create" locationId={selectedLocationId} />;
}

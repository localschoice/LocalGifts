"use client";

import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useBenefits } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import BenefitEditor from "@/components/business/BenefitEditor";

export default function CreateBenefitPage() {
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data } = useBenefits(selectedLocationId);

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Create Benefit" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar first.</p>
      </>
    );
  }

  return <BenefitEditor mode="create" locationId={selectedLocationId} location={data?.location} />;
}

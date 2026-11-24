"use client";

import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useBenefits } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import BenefitEditor from "@/components/business/BenefitEditor";

export default function EditBenefitPage() {
  const { dealId } = useParams();
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data, isLoading } = useBenefits(selectedLocationId);
  const benefit = data?.deals?.find((d) => d.id === dealId);

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Edit Benefit" />
        <p className="p-6 text-sm text-muted-fg">Select a location from the sidebar first.</p>
      </>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-16">
        <Loader2 className="animate-spin text-muted-fg" size={24} />
      </div>
    );
  }

  if (!benefit) {
    return (
      <>
        <PageHeader title="Edit Benefit" />
        <p className="p-6 text-sm text-muted-fg">Benefit not found.</p>
      </>
    );
  }

  return <BenefitEditor mode="edit" locationId={selectedLocationId} location={data?.location} benefit={benefit} />;
}

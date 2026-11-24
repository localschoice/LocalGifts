"use client";

import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useSelectedLocationStore } from "@/store/useSelectedLocationStore";
import { useLgGift } from "@/hooks/useBusiness";
import PageHeader from "@/components/admin/PageHeader";
import LgGiftEditor from "@/components/business/LgGiftEditor";

export default function EditLgGiftPage() {
  const { giftId } = useParams();
  const selectedLocationId = useSelectedLocationStore((s) => s.selectedLocationId);
  const { data: gift, isLoading } = useLgGift(selectedLocationId, giftId);

  if (!selectedLocationId) {
    return (
      <>
        <PageHeader title="Edit Gift" />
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

  if (!gift) {
    return (
      <>
        <PageHeader title="Edit Gift" />
        <p className="p-6 text-sm text-muted-fg">Gift not found.</p>
      </>
    );
  }

  return <LgGiftEditor mode="edit" locationId={selectedLocationId} gift={gift} />;
}

"use client";

// Client, 31 Dec 2026: the Haarlem 30 ideas-page texts (questions, answers, buttons) and the contact details used in the emails.
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { SelectedPageTextsEditor } from "@/components/admin/siteContent/SelectedPageTextsEditor";
import { SiteContactCard } from "@/components/admin/siteContent/SiteContactCard";

export default function SelectedPageTextsPage() {
  return (
    <>
      <PageHeader title="Page texts" description="The questions, answers and buttons on the ideas page of every Haarlem 30 invitation." />
      <div className="max-w-3xl space-y-6 p-4 sm:p-6">
        <Link href="/lg-admin/selected" className="inline-flex items-center gap-1 text-sm text-muted-fg hover:text-charcoal">
          <ArrowLeft className="size-4" aria-hidden="true" /> Haarlem 30 invitations
        </Link>
        <p className="text-sm text-muted-fg">
          One set of texts for all businesses. Saved changes show on every personal page, also on links already sent. Open a business&apos;s
          preview on the invitations page to see the result.
        </p>
        <SelectedPageTextsEditor />
        <SiteContactCard />
      </div>
    </>
  );
}

"use client";

import { use } from "react";
import StoryEditor from "@/components/admin/stories/StoryEditor";

export default function StoryDetailPage({ params }) {
  const { id } = use(params);
  return <StoryEditor id={id} />;
}

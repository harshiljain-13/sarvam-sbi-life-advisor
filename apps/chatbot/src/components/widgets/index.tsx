"use client";

import type { Lang, UserTurn, Widget } from "@/lib/types";
import { Chips } from "./Chips";
import { PlanCarousel } from "./PlanCarousel";
import { CompareTable } from "./CompareTable";
import { CoverSliders } from "./CoverSliders";
import { DobPicker } from "./DobPicker";
import { OtpWidget } from "./OtpWidget";
import { FormStep } from "./FormStep";
import { UploadWidget } from "./UploadWidget";
import { ExtractedCheck } from "./ExtractedCheck";
import { ReviewCard } from "./ReviewCard";
import { StatusTracker } from "./StatusTracker";
import { OfferCard } from "./OfferCard";

type P = { widget: Widget; lang: Lang; sid: string; active: boolean; onAnswer: (turn: UserTurn, label: string) => void };

export function WidgetView(p: P) {
  const w = p.widget;
  switch (w.kind) {
    case "chips": return <Chips {...p} widget={w} />;
    case "plans": return <PlanCarousel {...p} widget={w} />;
    case "compare": return <CompareTable {...p} widget={w} />;
    case "cover": return <CoverSliders {...p} widget={w} />;
    case "dob": return <DobPicker {...p} widget={w} />;
    case "otp": return <OtpWidget {...p} widget={w} />;
    case "form": return <FormStep {...p} widget={w} />;
    case "upload": return <UploadWidget {...p} widget={w} />;
    case "extracted": return <ExtractedCheck {...p} widget={w} />;
    case "review": return <ReviewCard {...p} widget={w} />;
    case "tracker": return <StatusTracker {...p} widget={w} />;
    case "offer": return <OfferCard {...p} widget={w} />;
  }
}

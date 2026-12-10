"use client";

import React from "react";
import { ShieldCheck } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";

interface VerifiedBadgeProps {
  isVerified?: boolean;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}

export function VerifiedBadge({
  isVerified,
  size = "md",
  showLabel = true
}: VerifiedBadgeProps) {
  const { t } = useLanguage();
  const badgeLabel = t("common.verified", "Verified");
  const badgeTooltip = t(
    "common.verifiedTooltip",
    "Verified by the platform administration"
  );

  if (!isVerified) {
    return null;
  }

  const sizeClasses = {
    sm: "text-xs px-2 py-0.5 gap-1",
    md: "text-sm px-2.5 py-1 gap-1.5",
    lg: "text-base px-3 py-1.5 gap-2 font-medium"
  };

  const iconSizes = {
    sm: 13,
    md: 16,
    lg: 18
  };

  return (
    <span
      role="img"
      aria-label={badgeTooltip}
      className={`inline-flex shrink-0 items-center rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold shadow-sm ${sizeClasses[size]}`}
      title={badgeTooltip}
    >
      <ShieldCheck
        size={iconSizes[size]}
        className="text-emerald-700 flex-shrink-0"
        aria-hidden="true"
      />
      {showLabel && <span>{badgeLabel}</span>}
    </span>
  );
}


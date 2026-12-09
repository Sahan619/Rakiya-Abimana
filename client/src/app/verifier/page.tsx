"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  FileCheck,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Lock,
  ExternalLink,
  ClipboardList,
  TrendingUp,
  UserCheck
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../lib/api";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

export default function VerifierQueuePage() {
  const { can, loading: authLoading } = useAuth();
  const hasReviewAccess = can("verification:review") || can("pitch:review");

  const [activeTab, setActiveTab] = useState<"identity" | "pitches">("identity");
  const [identityQueue, setIdentityQueue] = useState<any[]>([]);
  const [pitchQueue, setPitchQueue] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Review modal state
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [reviewType, setReviewType] = useState<"identity" | "pitch">("identity");
  const [decision, setDecision] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [rejectionReason, setRejectionReason] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Verifier checklist checkboxes
  const [checklist, setChecklist] = useState({
    nicValidFormat: true,
    dobMatchesNic: true,
    gramaDocAuthentic: true,
    businessProofVerified: true
  });

  useEffect(() => {
    if (!authLoading && hasReviewAccess) fetchQueues();
  }, [authLoading, hasReviewAccess]);

  const fetchQueues = async () => {
    setLoading(true);
    try {
      const [idRes, pitchRes] = await Promise.all([
        can("verification:review") ? api.get("/verification/queue?status=PENDING") : Promise.resolve(null),
        can("pitch:review") ? api.get("/pitches/verifier/queue") : Promise.resolve(null)
      ]);
      if (idRes?.queue) setIdentityQueue(idRes.queue);
      if (pitchRes?.queue) setPitchQueue(pitchRes.queue);
    } catch (err) {
      console.error("Failed to load verification queues", err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenReview = (item: any, type: "identity" | "pitch") => {
    setSelectedItem(item);
    setReviewType(type);
    setDecision("APPROVE");
    setRejectionReason("");
    setError(null);
    if (type === "identity") {
      setChecklist({
        nicValidFormat: item.nicFormat !== "INVALID",
        dobMatchesNic: item.dobMatch,
        gramaDocAuthentic: !!item.gramaNiladhariDocUrl,
        businessProofVerified: !!item.businessRegDocUrl
      });
    }
  };

  const handleSubmitDecision = async () => {
    if (decision === "REJECT" && !rejectionReason.trim()) {
      setError("A rejection reason is mandatory when declining a verification or pitch.");
      return;
    }

    setSubmittingReview(true);
    setError(null);

    try {
      if (reviewType === "identity") {
        await api.post(`/verification/${selectedItem.id}/review`, {
          decision,
          rejectionReason: decision === "REJECT" ? rejectionReason.trim() : undefined,
          checklist
        });
      } else {
        await api.post(`/pitches/${selectedItem.id}/review`, {
          decision,
          rejectionReason: decision === "REJECT" ? rejectionReason.trim() : undefined,
          checklist
        });
      }

      setSelectedItem(null);
      await fetchQueues();
    } catch (err: any) {
      setError(err.message || "Failed to submit review decision");
    } finally {
      setSubmittingReview(false);
    }
  };

  if (authLoading) {
    return <div className="text-center py-12 text-gray-500 font-medium">Checking access...</div>;
  }

  if (!hasReviewAccess) {
    return (
      <div className="max-w-md mx-auto text-center py-12 bg-white rounded-2xl border border-gray-200 p-6">
        <ShieldCheck className="mx-auto text-gray-400 mb-3" size={40} />
        <h2 className="text-lg font-bold text-gray-900">Access Restricted</h2>
        <p className="text-gray-500 text-xs mt-1">
          This portal is reserved for appointed Sri Lankan Verification Officers and Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
      <aside className="surface-card p-5 lg:sticky lg:top-24">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-50 text-accent-700"><FileCheck size={21} /></span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[.16em] text-accent-700">Review workspace</p>
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-slate-950">Verifier queue</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">Review identity, business, and proposal submissions.</p>

        <nav className="mt-6 grid gap-1" aria-label="Verification queue sections">
          {can("verification:review") && <button type="button" onClick={() => setActiveTab("identity")} aria-current={activeTab === "identity" ? "page" : undefined} className={`flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 text-left text-sm font-semibold transition ${activeTab === "identity" ? "bg-primary-700 text-white shadow-sm" : "text-slate-600 hover:bg-primary-50 hover:text-primary-800"}`}>
            <span className="flex items-center gap-3"><UserCheck size={17} />Identity & business</span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${activeTab === "identity" ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600"}`}>{identityQueue.length}</span>
          </button>}
          {can("pitch:review") && <button type="button" onClick={() => setActiveTab("pitches")} aria-current={activeTab === "pitches" ? "page" : undefined} className={`flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 text-left text-sm font-semibold transition ${activeTab === "pitches" ? "bg-primary-700 text-white shadow-sm" : "text-slate-600 hover:bg-primary-50 hover:text-primary-800"}`}>
            <span className="flex items-center gap-3"><TrendingUp size={17} />Proposal reviews</span>
            <span className={`rounded-full px-2 py-0.5 text-xs ${activeTab === "pitches" ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600"}`}>{pitchQueue.length}</span>
          </button>}
        </nav>
      </aside>

      <div className="min-w-0 space-y-6">
      {/* Tab 1: Identity & Business Verification Queue */}
      {activeTab === "identity" && (
        <div className="space-y-4">
          {loading ? (
            <div className="text-center py-12 text-gray-500 font-medium">Loading identity queue...</div>
          ) : identityQueue.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-300 p-8">
              <CheckCircle2 className="mx-auto text-emerald-500 mb-2" size={40} />
              <p className="font-bold text-gray-700">All identity verification requests have been processed!</p>
            </div>
          ) : (
            identityQueue.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                  <div>
                    <h2 className="font-bold text-base text-gray-900">{item.fullName}</h2>
                    <p className="text-xs text-gray-500">
                      {item.email} • {item.phone || "No phone"} • District: <strong>{item.district}</strong>
                    </p>
                    <div className="flex gap-1 mt-1">
                      {item.roles.map((r: string) => (
                        <span key={r} className="text-[10px] bg-gray-100 text-gray-700 px-2 py-0.5 rounded font-semibold">
                          {r}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenReview(item, "identity")}
                    className="bg-amber-700 hover:bg-amber-800 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-sm"
                  >
                    Review & Decide
                  </button>
                </div>

                {/* Secure Decrypted Details for Verifier */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-50/60 p-3.5 rounded-xl border border-amber-200 text-xs">
                  <div>
                    <span className="text-amber-800 font-semibold block">Decrypted NIC:</span>
                    <span className="font-mono font-bold text-amber-950 text-sm tracking-wider">
                      {item.rawNic}
                    </span>
                    <span className="text-[10px] text-gray-500 block">Format: {item.nicFormat}</span>
                  </div>

                  <div>
                    <span className="text-amber-800 font-semibold block">System DOB Match:</span>
                    <span
                      className={`font-bold px-2 py-0.5 rounded text-[11px] inline-block mt-0.5 ${
                        item.dobMatch
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-red-100 text-red-900"
                      }`}
                    >
                      {item.dobMatch ? "MATCHED (System-set)" : "DOB MISMATCH"}
                    </span>
                    <span className="text-[10px] text-gray-500 block mt-0.5">
                      DOB: {new Date(item.dateOfBirth).toLocaleDateString()}
                    </span>
                  </div>

                  <div>
                    <span className="text-amber-800 font-semibold block">Attached Documents:</span>
                    <div className="space-y-1 mt-0.5">
                      {item.gramaNiladhariDocUrl ? (
                        <a
                          href={`${API_BASE_URL}/verification/document/${item.id}/gramaNiladhariDoc`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-700 hover:underline flex items-center space-x-1 font-semibold"
                        >
                          <ExternalLink size={12} />
                          <span>Grama Niladhari Cert</span>
                        </a>
                      ) : (
                        <span className="text-gray-400">No Grama Cert</span>
                      )}
                      {item.businessRegDocUrl && (
                        <a
                          href={`${API_BASE_URL}/verification/document/${item.id}/businessRegDoc`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-700 hover:underline flex items-center space-x-1 font-semibold"
                        >
                          <ExternalLink size={12} />
                          <span>Business Reg Doc</span>
                        </a>
                      )}
                      {item.institutionDocUrl && (
                        <a
                          href={`${API_BASE_URL}/verification/document/${item.id}/institutionDoc`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-700 hover:underline flex items-center space-x-1 font-semibold"
                        >
                          <ExternalLink size={12} />
                          <span>Institution Doc</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Pitches Review Queue */}
      {activeTab === "pitches" && (
        <div className="space-y-4">
          {loading ? (
            <div className="text-center py-12 text-gray-500 font-medium">Loading pitch queue...</div>
          ) : pitchQueue.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-gray-300 p-8">
              <CheckCircle2 className="mx-auto text-emerald-500 mb-2" size={40} />
              <p className="font-bold text-gray-700">All pending pitches have been reviewed!</p>
            </div>
          ) : (
            pitchQueue.map((pitch) => (
              <div
                key={pitch.id}
                className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                  <div>
                    <h2 className="font-bold text-base sm:text-lg text-gray-900">{pitch.title}</h2>
                    <p className="text-xs text-gray-500">
                      By: <strong>{pitch.entrepreneur?.fullName}</strong> ({pitch.entrepreneur?.email}) • District: <strong>{pitch.district?.nameEn}</strong> • Sector: <strong>{pitch.sector?.nameEn}</strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenReview(pitch, "pitch")}
                    className="bg-amber-700 hover:bg-amber-800 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-sm"
                  >
                    Review Pitch
                  </button>
                </div>

                <div className="bg-gray-50 p-3 rounded-xl text-xs text-gray-700 space-y-1">
                  <div className="flex justify-between font-bold text-teal-800">
                    <span>Target: Rs. {pitch.fundingNeeded?.toLocaleString()} ({pitch.fundingType})</span>
                    <span>Submitted: {new Date(pitch.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="line-clamp-3 leading-relaxed mt-1 text-gray-600">{pitch.story}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Review Modal Dialog */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-gray-900 border-b border-gray-100 pb-2">
              Verifier Decision: {reviewType === "identity" ? "Identity Verification" : "Pitch Review"}
            </h3>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center space-x-2">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {/* Checklist */}
            {reviewType === "identity" && (
              <div className="space-y-2 text-xs bg-gray-50 p-3.5 rounded-xl border border-gray-200">
                <p className="font-bold text-gray-800 uppercase text-[11px]">Verification Checklist:</p>
                <label className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={checklist.nicValidFormat}
                    onChange={(e) => setChecklist({ ...checklist, nicValidFormat: e.target.checked })}
                    className="rounded text-primary-600"
                  />
                  <span>NIC format conforms to DRP standard (old/new)</span>
                </label>
                <label className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={checklist.dobMatchesNic}
                    onChange={(e) => setChecklist({ ...checklist, dobMatchesNic: e.target.checked })}
                    className="rounded text-primary-600"
                  />
                  <span>System DOB check confirmed match with NIC embedded birth date</span>
                </label>
                <label className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={checklist.gramaDocAuthentic}
                    onChange={(e) => setChecklist({ ...checklist, gramaDocAuthentic: e.target.checked })}
                    className="rounded text-primary-600"
                  />
                  <span>Grama Niladhari certificate stamp & division verified</span>
                </label>
              </div>
            )}

            {/* Decision Radio */}
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Decision</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDecision("APPROVE")}
                  className={`py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 border transition ${
                    decision === "APPROVE"
                      ? "bg-emerald-700 text-white border-emerald-700 shadow-sm"
                      : "bg-white text-gray-700 border-gray-300"
                  }`}
                >
                  <CheckCircle2 size={16} />
                  <span>Approve & Publish</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDecision("REJECT")}
                  className={`py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 border transition ${
                    decision === "REJECT"
                      ? "bg-red-700 text-white border-red-700 shadow-sm"
                      : "bg-white text-gray-700 border-gray-300"
                  }`}
                >
                  <XCircle size={16} />
                  <span>Reject / Decline</span>
                </button>
              </div>
            </div>

            {/* Required Rejection Reason if rejecting */}
            {decision === "REJECT" && (
              <div>
                <label className="block text-xs font-bold text-red-700 uppercase mb-1">
                  Required Rejection Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Specify why this was rejected (e.g. NIC DOB mismatch, blurry Grama Niladhari certificate, incomplete business story)..."
                  className="w-full px-3 py-2 border border-red-300 rounded-lg text-xs"
                />
              </div>
            )}

            <div className="flex justify-end space-x-2 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingReview}
                onClick={handleSubmitDecision}
                className="px-5 py-2 text-xs font-bold bg-primary-700 hover:bg-primary-800 text-white rounded-xl shadow disabled:opacity-50"
              >
                {submittingReview ? "Submitting..." : "Confirm Decision"}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

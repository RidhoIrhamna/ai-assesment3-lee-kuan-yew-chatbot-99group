"use client";

import { useEffect, useState } from "react";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import { CorpusBrowser } from "@/components/CorpusBrowser";
import { EvalArchitectureView } from "@/components/EvalArchitectureView";
import { Masthead } from "@/components/Masthead";
import { SidebarDossier } from "@/components/SidebarDossier";
import type { PipelineEvent } from "@/lib/rag/pipeline-schemas";
import type {
  ActiveStepState,
  ActiveTab,
  DialogueTurn,
  HealthInfo,
  PipelineLedgerData,
  ProviderChoice,
} from "@/lib/types";

function createEmptyLedger(): PipelineLedgerData {
  return {
    plan: null,
    steps: [],
    initialCritic: null,
    finalCritic: null,
    criticSkipped: false,
    criticSkipReason: null,
    patch: null,
    totalDurationMs: 0,
    totalUsage: { promptTokens: 0, candidatesTokens: 0, totalTokens: 0 },
  };
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("dialogue");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [provider, setProvider] = useState<ProviderChoice>("auto");
  const [enableCritic, setEnableCritic] = useState(true);
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [liveLedger, setLiveLedger] = useState<PipelineLedgerData | null>(null);
  const [liveActiveStep, setLiveActiveStep] = useState<ActiveStepState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showTrace, setShowTrace] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data: HealthInfo) => setHealth(data))
      .catch(() => setHealth(null));
  }, []);

  async function handleSend(question: string) {
    setActiveTab("dialogue");
    setError(null);

    const userTurn: DialogueTurn = {
      id: `u_${Date.now()}`,
      role: "user",
      content: question,
      createdAt: new Date().toISOString(),
    };

    setTurns((prev) => [...prev, userTurn]);
    setIsLoading(true);
    setLiveLedger(createEmptyLedger());
    setLiveActiveStep(null);

    try {
      const historyPayload = turns.slice(-8).map((t) => ({
        role: t.role,
        content: t.content,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          history: historyPayload,
          provider,
          enableCritic,
          stream: true,
        }),
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.message ?? "Unable to reach the archival engine.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const lines = frame
            .split("\n")
            .map((l) => l.trim())
            .filter((l) => l.startsWith("data:"));

          for (const line of lines) {
            const payloadStr = line.slice(5).trim();
            if (!payloadStr) continue;
            let event: PipelineEvent;
            try {
              event = JSON.parse(payloadStr) as PipelineEvent;
            } catch {
              continue;
            }

            if (event.type === "step:start") {
              setLiveActiveStep({
                step: event.step,
                label: event.label,
                model: event.model,
                tier: event.tier,
              });
            } else if (event.type === "step:complete") {
              setLiveActiveStep(null);
              setLiveLedger((prev) => {
                const base = prev ?? createEmptyLedger();
                return {
                  ...base,
                  plan: event.plan ?? base.plan,
                  steps: [...base.steps, event.trace],
                  totalUsage: {
                    promptTokens:
                      base.totalUsage.promptTokens + event.trace.usage.promptTokens,
                    candidatesTokens:
                      base.totalUsage.candidatesTokens +
                      event.trace.usage.candidatesTokens,
                    totalTokens:
                      base.totalUsage.totalTokens + event.trace.usage.totalTokens,
                  },
                };
              });
            } else if (event.type === "critic:review") {
              setLiveLedger((prev) => {
                const base = prev ?? createEmptyLedger();
                return event.phase === "initial"
                  ? { ...base, initialCritic: event.report }
                  : { ...base, finalCritic: event.report };
              });
            } else if (event.type === "patch:applied") {
              setLiveLedger((prev) => ({
                ...(prev ?? createEmptyLedger()),
                patch: event.patch,
              }));
            } else if (event.type === "critic:skipped") {
              setLiveLedger((prev) => ({
                ...(prev ?? createEmptyLedger()),
                criticSkipped: true,
                criticSkipReason: event.reason,
              }));
            } else if (event.type === "pipeline:error") {
              setError(event.message);
            } else if (event.type === "response:ready") {
              const r = event.result;
              const assistantTurn: DialogueTurn = {
                id: `a_${Date.now()}`,
                role: "assistant",
                content: r.answer,
                citations: r.citations,
                telemetry: r.telemetry,
                ledger: {
                  plan: r.plan,
                  steps: r.steps,
                  initialCritic: r.initialCritic,
                  finalCritic: r.finalCritic,
                  criticSkipped: r.criticSkipped,
                  criticSkipReason: r.criticSkipReason,
                  patch: r.patch,
                  totalDurationMs: r.totalDurationMs,
                  totalUsage: r.totalUsage,
                },
                createdAt: new Date().toISOString(),
              };
              setTurns((prev) => [...prev, assistantTurn]);
            }
          }
        }
      }
    } catch {
      setError("Network error while contacting the archival API.");
    } finally {
      setIsLoading(false);
      setLiveActiveStep(null);
      setLiveLedger(null);
    }
  }

  function handleResetChat() {
    setTurns([]);
    setError(null);
  }

  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Masthead
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        health={health}
        onToggleMobileSidebar={() => setMobileSidebarOpen((v) => !v)}
      />

      {activeTab === "dialogue" ? (
        <div className="mx-auto flex w-full max-w-7xl flex-1">
          <SidebarDossier
            health={health}
            provider={provider}
            onChangeProvider={setProvider}
            enableCritic={enableCritic}
            onToggleCritic={() => setEnableCritic((v) => !v)}
            showTrace={showTrace}
            onToggleTrace={() => setShowTrace((v) => !v)}
            onSelectPrompt={(q) => void handleSend(q)}
            onResetChat={handleResetChat}
            hasMessages={turns.length > 0}
            mobileOpen={mobileSidebarOpen}
            onCloseMobile={() => setMobileSidebarOpen(false)}
          />
          <ChatWorkspace
            turns={turns}
            isLoading={isLoading}
            liveLedger={liveLedger}
            liveActiveStep={liveActiveStep}
            error={error}
            showTrace={showTrace}
            health={health}
            onSend={handleSend}
          />
        </div>
      ) : activeTab === "corpus" ? (
        <main className="flex-1">
          <CorpusBrowser />
        </main>
      ) : (
        <main className="flex-1">
          <EvalArchitectureView />
        </main>
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { ClientShell } from "@/components/client/ClientShell";
import { MessagingWorkspace } from "@/components/messaging/MessagingWorkspace";
import { resolveConversationApi } from "@/lib/api";

export const ClientConversationsPage: React.FC = () => {
  const { id, conversationId } = useParams<{ id?: string; conversationId?: string }>();
  const navigate = useNavigate();
  const rawParam = conversationId ?? id ?? null;
  const [resolvedId, setResolvedId] = useState<string | null>(
    rawParam && rawParam.startsWith("conv_") ? rawParam : null
  );
  const [resolving, setResolving] = useState<boolean>(
    Boolean(rawParam && !rawParam.startsWith("conv_"))
  );

  useEffect(() => {
    let active = true;
    if (!rawParam) {
      setResolvedId(null);
      setResolving(false);
      return;
    }
    if (rawParam.startsWith("conv_")) {
      setResolvedId(rawParam);
      setResolving(false);
      return;
    }
    setResolving(true);
    resolveConversationApi({ contextType: "application", applicationId: rawParam })
      .then((res) => {
        if (!active) return;
        setResolvedId(res.conversationId);
        navigate(`/client/conversations/${encodeURIComponent(res.conversationId)}`, {
          replace: true,
        });
      })
      .catch(() => {
        if (active) setResolving(false);
      });
    return () => {
      active = false;
    };
  }, [rawParam, navigate]);

  return (
    <ClientShell
      activeSection="conversations"
      pageTitle="Conversations"
      pageDescription="Real-time messaging with freelancers across opportunities, inquiries, and projects."
      breadcrumbLabel="Conversations"
    >
      <div className="mx-auto max-w-7xl">
        {resolving ? (
          <div className="flex items-center justify-center py-16 text-xs text-ink/70">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Opening conversation...
          </div>
        ) : (
          <MessagingWorkspace
            role="client"
            initialConversationId={resolvedId}
            onSelectConversation={(convId) =>
              navigate(`/client/conversations/${encodeURIComponent(convId)}`)
            }
          />
        )}
      </div>
    </ClientShell>
  );
};

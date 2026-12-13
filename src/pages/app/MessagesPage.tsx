import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AppShell } from "@/components/app/AppShell";
import { MessagingWorkspace } from "@/components/messaging/MessagingWorkspace";

export const MessagesPage: React.FC = () => {
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();

  return (
    <AppShell
      activeSection="messages"
      pageTitle="Messages"
      pageDescription="Real-time conversations with clients, attachments, and BriefReady intelligence."
      breadcrumbLabel="Messages"
    >
      <div className="mx-auto max-w-7xl">
        <MessagingWorkspace
          role="freelancer"
          initialConversationId={conversationId ?? null}
          onSelectConversation={(id) => navigate(`/app/messages/${id}`)}
        />
      </div>
    </AppShell>
  );
};

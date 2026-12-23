import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';
import { useTheme } from './context/ThemeContext.jsx';
import { useToast } from './context/ToastContext.jsx';
import { api, streamPost } from './lib/api.js';
import { speakText, stopSpeaking } from './lib/speech.js';
import { AuthPage } from './components/AuthPage.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { ChatHeader } from './components/ChatHeader.jsx';
import { WelcomeScreen } from './components/WelcomeScreen.jsx';
import { MessageList } from './components/MessageList.jsx';
import { ChatInput } from './components/ChatInput.jsx';
import { SettingsModal } from './components/SettingsModal.jsx';
import { ConfirmDialog } from './components/ConfirmDialog.jsx';
import { BrandLogo } from './components/BrandLogo.jsx';

function ChatWorkspace() {
  const { user, settings, aiStatus, logout, updateSettings } = useAuth();
  const { setTheme } = useTheme();
  const { toast } = useToast();

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [conversations, setConversations] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [memories, setMemories] = useState([]);

  const [inputValue, setInputValue] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);

  const [streamingMessage, setStreamingMessage] = useState(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef(null);

  const [speakingMessageId, setSpeakingMessageId] = useState(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('profile');

  const [confirmState, setConfirmState] = useState(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [selectedModel, setSelectedModel] = useState(settings?.model || 'gemini-3.5-flash-lite');

  // Sync theme & model from saved user settings on login
  useEffect(() => {
    if (settings?.theme) setTheme(settings.theme);
    if (settings?.model) setSelectedModel(settings.model);
  }, [settings?.theme, settings?.model, setTheme]);

  // Stop speech when leaving workspace
  useEffect(() => () => stopSpeaking(), []);

  // Load conversations (debounced on search)
  const loadConversations = useCallback(async (q = '') => {
    setLoadingConversations(true);
    try {
      const data = await api.listConversations(q);
      setConversations(data.conversations || []);
    } catch (err) {
      toast(err.message || 'Failed to load conversations.', 'error');
    } finally {
      setLoadingConversations(false);
    }
  }, [toast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadConversations(searchQuery);
    }, searchQuery ? 220 : 0);
    return () => clearTimeout(timer);
  }, [searchQuery, loadConversations]);

  // Load memories
  const loadMemories = useCallback(async () => {
    try {
      const data = await api.listMemories();
      setMemories(data.memories || []);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  // Select a conversation
  const handleSelectConversation = useCallback(
    async (convId) => {
      if (isStreaming) {
        abortRef.current?.abort();
      }
      stopSpeaking();
      setSpeakingMessageId(null);
      setLoadingMessages(true);
      try {
        const data = await api.getConversation(convId);
        setActiveConversation(data.conversation);
        setMessages(data.messages || []);
        if (data.conversation?.model) setSelectedModel(data.conversation.model);
      } catch (err) {
        toast(err.message || 'Could not load conversation.', 'error');
      } finally {
        setLoadingMessages(false);
      }
    },
    [isStreaming, toast]
  );

  // Start new chat
  const handleNewChat = useCallback(() => {
    if (isStreaming) {
      abortRef.current?.abort();
    }
    stopSpeaking();
    setSpeakingMessageId(null);
    setActiveConversation(null);
    setMessages([]);
    setInputValue('');
    if (settings?.model) setSelectedModel(settings.model);
  }, [isStreaming, settings?.model]);

  // Upload files
  const handleFilesSelected = async (files) => {
    const remainingSlots = Math.max(0, 6 - pendingAttachments.length);
    const toUpload = files.slice(0, remainingSlots);
    if (toUpload.length === 0) {
      toast('You can attach up to 6 files per message.', 'error');
      return;
    }

    setUploading(true);
    try {
      for (const file of toUpload) {
        const data = await api.uploadFile(file);
        setPendingAttachments((prev) => [...prev, data.attachment]);
      }
    } catch (err) {
      toast(err.message || 'File upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAttachment = async (att) => {
    setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id));
    try {
      await api.deletePendingUpload(att.id);
    } catch {
      // ignore
    }
  };

  // Send message with SSE streaming
  const sendMessage = useCallback(
    async (overridePrompt) => {
      const content = (overridePrompt !== undefined ? overridePrompt : inputValue).trim();
      const attachmentsToSend = overridePrompt !== undefined ? [] : pendingAttachments;

      if (!content && attachmentsToSend.length === 0) return;
      if (isStreaming) return;

      stopSpeaking();
      setSpeakingMessageId(null);

      if (overridePrompt === undefined) {
        setInputValue('');
        setPendingAttachments([]);
      }

      const controller = new AbortController();
      abortRef.current = controller;
      setIsStreaming(true);

      const tempAssistantId = `streaming-${Date.now()}`;
      let accumulated = '';
      let streamConvId = activeConversation?.id || null;

      setStreamingMessage({
        id: tempAssistantId,
        role: 'assistant',
        content: '',
        model: selectedModel,
        error: null,
        createdAt: null,
      });

      try {
        await streamPost(
          '/api/chat/stream',
          {
            conversationId: streamConvId,
            content,
            attachmentIds: attachmentsToSend.map((a) => a.id),
            model: selectedModel,
          },
          {
            signal: controller.signal,
            onEvent: (event, data) => {
              if (event === 'meta') {
                streamConvId = data.conversation.id;
                setActiveConversation(data.conversation);
                if (data.userMessage) {
                  setMessages((prev) => [...prev, data.userMessage]);
                }
                setConversations((prev) => {
                  const filtered = prev.filter((c) => c.id !== data.conversation.id);
                  return [
                    {
                      ...data.conversation,
                      updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
                      createdAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
                      messageCount: 1,
                      preview: content.slice(0, 90),
                    },
                    ...filtered,
                  ];
                });
              } else if (event === 'delta') {
                accumulated += data.text || '';
                setStreamingMessage((prev) =>
                  prev ? { ...prev, content: accumulated } : prev
                );
              } else if (event === 'error') {
                setStreamingMessage(null);
                setMessages((prev) => [
                  ...prev,
                  {
                    id: data.messageId || `err-${Date.now()}`,
                    conversationId: streamConvId,
                    role: 'assistant',
                    content: '',
                    model: data.model || selectedModel,
                    error: data.message,
                    createdAt: data.createdAt || new Date().toISOString(),
                    attachments: [],
                  },
                ]);
                toast(data.message, 'error', 5000);
              } else if (event === 'done') {
                setStreamingMessage(null);
                if (data.message) {
                  setMessages((prev) => [...prev, data.message]);
                  if (settings?.autoSpeak && data.message.content && !data.stopped) {
                    setSpeakingMessageId(data.message.id);
                    speakText(data.message.content, {
                      voiceName: settings.voiceName,
                      rate: settings.voiceRate,
                      pitch: settings.voicePitch,
                      onEnd: () => setSpeakingMessageId(null),
                      onError: () => setSpeakingMessageId(null),
                    });
                  }
                }
                if (data.title && streamConvId) {
                  setActiveConversation((prev) =>
                    prev && prev.id === streamConvId ? { ...prev, title: data.title } : prev
                  );
                  setConversations((prev) =>
                    prev.map((c) => (c.id === streamConvId ? { ...c, title: data.title } : c))
                  );
                }
                if (Array.isArray(data.newMemories) && data.newMemories.length > 0) {
                  setMemories((prev) => [...data.newMemories, ...prev]);
                  toast(
                    data.newMemories.length === 1
                      ? `Remembered: "${data.newMemories[0].content}"`
                      : `Saved ${data.newMemories.length} new personal memories`,
                    'info',
                    4200
                  );
                }
              } else if (event === 'title') {
                if (data.title && streamConvId) {
                  setActiveConversation((prev) =>
                    prev && prev.id === streamConvId ? { ...prev, title: data.title } : prev
                  );
                  setConversations((prev) =>
                    prev.map((c) => (c.id === streamConvId ? { ...c, title: data.title } : c))
                  );
                }
              } else if (event === 'memories') {
                if (Array.isArray(data.newMemories) && data.newMemories.length > 0) {
                  setMemories((prev) => [...data.newMemories, ...prev]);
                  toast(
                    data.newMemories.length === 1
                      ? `Remembered: "${data.newMemories[0].content}"`
                      : `Saved ${data.newMemories.length} new personal memories`,
                    'info',
                    4200
                  );
                }
              }
            },
          }
        );
      } catch (err) {
        if (err.name !== 'AbortError') {
          setStreamingMessage(null);
          toast(err.message || 'Failed to send message.', 'error');
        } else {
          setStreamingMessage(null);
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
        if (streamConvId) {
          loadConversations(searchQuery);
        }
      }
    },
    [
      inputValue,
      pendingAttachments,
      isStreaming,
      activeConversation?.id,
      selectedModel,
      settings,
      toast,
      loadConversations,
      searchQuery,
    ]
  );

  // Stop generation
  const handleStop = () => {
    abortRef.current?.abort();
  };

  // Regenerate response
  const handleRegenerate = async (targetMsg) => {
    if (!activeConversation?.id || isStreaming) return;
    stopSpeaking();
    setSpeakingMessageId(null);

    const targetIndex = messages.findIndex((m) => m.id === targetMsg.id);
    if (targetIndex !== -1) {
      setMessages((prev) => prev.slice(0, targetIndex));
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    let accumulated = '';
    setStreamingMessage({
      id: `regen-${Date.now()}`,
      role: 'assistant',
      content: '',
      model: selectedModel,
      error: null,
      createdAt: null,
    });

    try {
      await streamPost(
        '/api/chat/regenerate',
        {
          conversationId: activeConversation.id,
          messageId: targetMsg.id,
          model: selectedModel,
        },
        {
          signal: controller.signal,
          onEvent: (event, data) => {
            if (event === 'delta') {
              accumulated += data.text || '';
              setStreamingMessage((prev) => (prev ? { ...prev, content: accumulated } : prev));
            } else if (event === 'error') {
              setStreamingMessage(null);
              setMessages((prev) => [
                ...prev,
                {
                  id: data.messageId || `err-${Date.now()}`,
                  conversationId: activeConversation.id,
                  role: 'assistant',
                  content: '',
                  model: data.model || selectedModel,
                  error: data.message,
                  createdAt: data.createdAt || new Date().toISOString(),
                  attachments: [],
                },
              ]);
              toast(data.message, 'error', 5000);
            } else if (event === 'done') {
              setStreamingMessage(null);
              if (data.message) {
                setMessages((prev) => [...prev, data.message]);
              }
            }
          },
        }
      );
    } catch (err) {
      setStreamingMessage(null);
      if (err.name !== 'AbortError') {
        toast(err.message || 'Could not regenerate response.', 'error');
      }
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
      loadConversations(searchQuery);
    }
  };

  // Copy response
  const handleCopy = async (text) => {
    try {
      await navigator.clipboard.writeText(text || '');
      toast('Copied to clipboard.', 'success', 1800);
    } catch {
      toast('Could not copy text.', 'error');
    }
  };

  // Read aloud toggle
  const handleSpeakToggle = (message) => {
    if (speakingMessageId === message.id) {
      stopSpeaking();
      setSpeakingMessageId(null);
      return;
    }
    setSpeakingMessageId(message.id);
    const ok = speakText(message.content, {
      voiceName: settings?.voiceName,
      rate: settings?.voiceRate ?? 1.0,
      pitch: settings?.voicePitch ?? 1.0,
      onEnd: () => setSpeakingMessageId(null),
      onError: () => setSpeakingMessageId(null),
    });
    if (!ok) {
      setSpeakingMessageId(null);
      toast('Text-to-speech is not supported in this browser.', 'error');
    }
  };

  // Rename conversation
  const handleRenameConversation = async (id, title) => {
    try {
      const data = await api.updateConversation(id, { title });
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: data.conversation.title } : c)));
      if (activeConversation?.id === id) {
        setActiveConversation(data.conversation);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // Delete single conversation
  const requestDeleteConversation = (conv) => {
    setConfirmState({
      type: 'delete-one',
      conv,
      title: 'Delete conversation?',
      description: `This will permanently delete "${conv.title}" and any files attached inside it.`,
      confirmLabel: 'Delete chat',
    });
  };

  // Clear all chats
  const requestClearAllChats = () => {
    setConfirmState({
      type: 'clear-all',
      title: 'Clear all chat history?',
      description:
        'All conversations and uploaded files will be permanently deleted. Your saved personal memories will remain intact.',
      confirmLabel: 'Clear all chats',
    });
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setConfirmLoading(true);
    try {
      if (confirmState.type === 'delete-one') {
        await api.deleteConversation(confirmState.conv.id);
        setConversations((prev) => prev.filter((c) => c.id !== confirmState.conv.id));
        if (activeConversation?.id === confirmState.conv.id) {
          setActiveConversation(null);
          setMessages([]);
        }
        toast('Conversation deleted.', 'info');
      } else if (confirmState.type === 'clear-all') {
        await api.clearAllConversations();
        setConversations([]);
        setActiveConversation(null);
        setMessages([]);
        toast('All chat history cleared.', 'info');
      }
      setConfirmState(null);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setConfirmLoading(false);
    }
  };

  const handleModelChange = async (modelId) => {
    setSelectedModel(modelId);
    try {
      await updateSettings({ model: modelId });
      if (activeConversation?.id) {
        await api.updateConversation(activeConversation.id, { model: modelId });
        setActiveConversation((prev) => (prev ? { ...prev, model: modelId } : prev));
      }
    } catch {
      // non-fatal
    }
  };

  const openSettings = (tab = 'profile') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const showWelcome = !loadingMessages && messages.length === 0 && !streamingMessage;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[var(--bg-app)]">
      <Sidebar
        open={sidebarOpen}
        onCloseMobile={() => {
          if (window.innerWidth < 1024) setSidebarOpen(false);
        }}
        onToggleCollapse={() => setSidebarOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversation?.id}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onRequestDeleteConversation={requestDeleteConversation}
        user={user}
        memoryCount={memories.length}
        onOpenSettings={openSettings}
        onLogout={logout}
        loadingConversations={loadingConversations}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <ChatHeader
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((o) => !o)}
          conversation={activeConversation}
          models={aiStatus?.models || []}
          selectedModel={selectedModel}
          onModelChange={handleModelChange}
          aiConfigured={Boolean(aiStatus?.configured)}
          memoryCount={memories.length}
          onOpenMemory={() => openSettings('memory')}
          onOpenSettings={openSettings}
          onRequestDeleteChat={() => activeConversation && requestDeleteConversation(activeConversation)}
        />

        {loadingMessages ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="flex items-center gap-2 text-[13px] text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading conversation…
            </div>
          </div>
        ) : showWelcome ? (
          <div className="flex flex-1 overflow-y-auto">
            <WelcomeScreen
              userName={user?.name}
              aiConfigured={Boolean(aiStatus?.configured)}
              onPromptClick={(prompt) => sendMessage(prompt)}
              onOpenSettings={openSettings}
            />
          </div>
        ) : (
          <MessageList
            messages={messages}
            streamingMessage={streamingMessage}
            userName={user?.name}
            speakingMessageId={speakingMessageId}
            onCopy={handleCopy}
            onSpeakToggle={handleSpeakToggle}
            onRegenerate={handleRegenerate}
            isBusy={isStreaming}
            fontSize={settings?.fontSize || 'medium'}
          />
        )}

        <ChatInput
          value={inputValue}
          onChange={setInputValue}
          onSend={() => sendMessage()}
          onStop={handleStop}
          isStreaming={isStreaming}
          attachments={pendingAttachments}
          uploading={uploading}
          onFilesSelected={handleFilesSelected}
          onRemoveAttachment={handleRemoveAttachment}
          onToast={toast}
        />
      </main>

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        memories={memories}
        onMemoriesChange={setMemories}
        onClearAllChats={() => {
          setSettingsOpen(false);
          requestClearAllChats();
        }}
        onLogout={logout}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        description={confirmState?.description || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        danger
        loading={confirmLoading}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-5 bg-[var(--bg-app)]">
        <BrandLogo size={54} thinking glow />
        <div className="text-[12.5px] font-medium text-[var(--text-muted)]">
          Loading NuvoraAi…
        </div>
      </div>
    );
  }

  return user ? <ChatWorkspace /> : <AuthPage />;
}

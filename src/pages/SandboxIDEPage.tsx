import { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChevronRight, ChevronDown, Folder, FolderOpen,
  Play, Send, X, Maximize2, Minimize2, Terminal as TerminalIcon,
  Sparkles, Code2, Settings, Trophy, Clock, AlertCircle,
  ArrowLeft, FileCode, FilePlus2, FolderPlus, Trash2, Pencil,
  Copy, ClipboardPaste, RefreshCcw
} from 'lucide-react';
import { useTranslatedContest } from '../hooks/useTranslatedContests';
import { generateSandboxFiles } from '../data/sandboxTemplates';
import { buildProblemMarkdown } from '../data/problemFile';
import { getLanguagesForCategory, getDefaultLanguageForCategory, languages } from '../data/languages';
import { FileNode, AIMessage, TerminalCommand } from '../types';
import MockModeSwitcher from '../components/MockModeSwitcher';
import MarkdownView from '../components/MarkdownView';
import ModelSelector from '../components/ModelSelector';
import { useModels } from '../hooks/useModels';
import { useSandboxLanguages } from '../hooks/useSandboxLanguages';
import { runAgent, buildSystemPrompt, type FsTree } from '../services/agentRuntime';
import { streamChat, StreamError } from '../services/aiStream';
import { enrollInContest, fetchProblemStarter } from '../services/contestService';
import {
  submitSolution,
  pollSubmission,
  getSubmission,
  type Submission,
} from '../services/submissionService';
import { ApiError } from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';

interface FileTreeItemProps {
  node: FileNode;
  depth: number;
  selectedNode: string | null;
  onSelect: (node: FileNode) => void;
  onToggle: (node: FileNode) => void;
}

function FileTreeItem({ node, depth, selectedNode, onSelect, onToggle }: FileTreeItemProps) {
  const isFolder = node.type === 'folder';
  const isSelected = selectedNode === node.id;
  
  const getFileIcon = (name: string) => {
    if (name.endsWith('.py')) return '🐍';
    if (name.endsWith('.js') || name.endsWith('.ts')) return '📜';
    if (name.endsWith('.cpp') || name.endsWith('.c')) return '⚡';
    if (name.endsWith('.java')) return '☕';
    if (name.endsWith('.md')) return '📝';
    if (name.endsWith('.txt')) return '📄';
    if (name.endsWith('.json')) return '📋';
    if (name.endsWith('.csv')) return '📊';
    if (name.endsWith('.ipynb')) return '📓';
    return '📄';
  };

  return (
    <div>
      <div
        className={`file-tree-item ${isSelected ? 'active' : ''}`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={() => isFolder ? onToggle(node) : onSelect(node)}
      >
        {isFolder ? (
          <>
            {node.isOpen ? (
              <ChevronDown className="w-4 h-4 text-gray-500" />
            ) : (
              <ChevronRight className="w-4 h-4 text-gray-500" />
            )}
            {node.isOpen ? (
              <FolderOpen className="w-4 h-4 text-yellow-500" />
            ) : (
              <Folder className="w-4 h-4 text-yellow-500" />
            )}
          </>
        ) : (
          <>
            <span className="w-4" />
            <span className="text-sm">{getFileIcon(node.name)}</span>
          </>
        )}
        <span className="text-sm truncate">{node.name}</span>
      </div>
      {isFolder && node.isOpen && node.children?.map(child => (
        <FileTreeItem
          key={child.id}
          node={child}
          depth={depth + 1}
          selectedNode={selectedNode}
          onSelect={onSelect}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}

export default function SandboxIDEPage() {
  const { t } = useTranslation();
  const { contestId, problemId } = useParams<{ contestId: string; problemId?: string }>();
  const location = useLocation();
  const submissionToLoadId = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('submission');
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [location.search]);
  const contest = useTranslatedContest(contestId || '');
  const problemIndex = useMemo(() => {
    const parsed = Number.parseInt(problemId ?? '0', 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }, [problemId]);
  const currentProblem = contest?.problems[problemIndex] ?? contest?.problems[0];
  const currentProblemIndex = currentProblem ? contest?.problems.indexOf(currentProblem) ?? 0 : 0;
  
  // Check if we're in mock mode
  const isMockMode = location.pathname.startsWith('/mock');
  const pathPrefix = isMockMode ? '/mock' : '';
  
  const [selectedLanguage, setSelectedLanguage] = useState('cpp');
  const [files, setFiles] = useState<FileNode[]>([]);
  const [selectedFile, setSelectedFile] = useState<FileNode | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [sandboxClipboard, setSandboxClipboard] = useState('');
  const [fileClipboard, setFileClipboard] = useState<FileNode | null>(null);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [pendingSubmissionLoad, setPendingSubmissionLoad] = useState<Submission | null>(null);
  const [terminalOutput, setTerminalOutput] = useState<TerminalCommand[]>([]);
  const [terminalInput, setTerminalInput] = useState('');
  const [showAI, setShowAI] = useState(false);
  const [aiMessages, setAiMessages] = useState<AIMessage[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [agentTokenUsage, setAgentTokenUsage] = useState({
    prompt: 0,
    completion: 0,
    total: 0,
  });
  const [terminalExpanded, setTerminalExpanded] = useState(false);
  const [showProblem, setShowProblem] = useState(true);
  const [codeMode, setCodeMode] = useState(false); // Terminal AI mode
  // Wallet balance shown in the header — refreshed every time the agent or
  // side-panel chat returns. Null = unknown / not yet refreshed.
  const [walletRemaining, setWalletRemaining] = useState<number | null>(null);
  // Enrollment status for the current (user, contest) pair. Drives the
  // "Sign in" / "Wallet empty" hints we surface in the AI panel and the
  // terminal `code` mode so the user understands why an action was blocked.
  const [enrollState, setEnrollState] = useState<
    | { state: 'idle' }
    | { state: 'pending' }
    | { state: 'ready'; remaining: number }
    | { state: 'unauthenticated' }
    | { state: 'error'; message: string }
  >({ state: 'idle' });

  const terminalRef = useRef<HTMLDivElement>(null);
  const aiChatRef = useRef<HTMLDivElement>(null);
  // Mutable mirror of `files` so the agent's tool calls can reach the latest
  // tree without rerunning the agent (`files` would be stale captured-by-closure).
  const fsRef = useRef<FsTree>([]);
  // CLI-agent conversation memory. The terminal agent has file tools and
  // should behave like Codex/OpenCode/Claude Code: one mode, no user-facing
  // plan/build switch.
  const codeHistoryRef = useRef<Array<Record<string, unknown>>>([]);
  // Conversation memory for the side-panel Q&A.
  const chatHistoryRef = useRef<Array<Record<string, unknown>>>([]);
  const activeWorkspaceKeyRef = useRef<string | null>(null);
  const languagePrefKeyRef = useRef<string | null>(null);
  const loadedSubmissionKeyRef = useRef<string | null>(null);
  const activeAgentAbortRef = useRef<AbortController | null>(null);

  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const { selected: selectedModel } = useModels();

  const workspaceStorageKey = useMemo(() => {
    if (!contestId || !currentProblem) return null;
    const owner = user?.id ?? 'anonymous';
    return `vibearena:sandbox:v1:${owner}:${contestId}:${currentProblem.id}:${selectedLanguage}`;
  }, [user?.id, contestId, currentProblem, selectedLanguage]);

  const languagePreferenceKey = useMemo(() => {
    if (!contestId || !currentProblem) return null;
    const owner = user?.id ?? 'anonymous';
    return `vibearena:sandbox-language:v1:${owner}:${contestId}:${currentProblem.id}`;
  }, [user?.id, contestId, currentProblem]);

  useEffect(() => { fsRef.current = files; }, [files]);

  useEffect(() => {
    if (!languagePreferenceKey || authLoading) return;
    if (languagePrefKeyRef.current === languagePreferenceKey) return;
    languagePrefKeyRef.current = languagePreferenceKey;
    try {
      const saved = localStorage.getItem(languagePreferenceKey);
      if (saved && saved !== selectedLanguage) setSelectedLanguage(saved);
    } catch {
      /* ignore unavailable storage */
    }
  }, [languagePreferenceKey, authLoading, selectedLanguage]);

  useEffect(() => {
    activeWorkspaceKeyRef.current = null;
    setWorkspaceReady(false);
  }, [workspaceStorageKey]);

  useEffect(() => {
    if (!workspaceReady || !workspaceStorageKey || files.length === 0) return;
    if (activeWorkspaceKeyRef.current !== workspaceStorageKey) return;
    const timer = window.setTimeout(() => {
      try {
        const liveTree = overlayEditorBuffer(fsRef.current);
        const selectedPath = selectedFile ? pathFromTree(liveTree, selectedFile.id) : null;
        localStorage.setItem(workspaceStorageKey, JSON.stringify({
          version: 1,
          savedAt: Date.now(),
          files: liveTree,
          selectedFilePath: selectedPath,
          selectedNodeId,
          editorContent,
          sandboxClipboard,
        }));
        if (languagePreferenceKey) {
          localStorage.setItem(languagePreferenceKey, selectedLanguage);
        }
        fsRef.current = liveTree;
      } catch {
        // Storage can be full or disabled; keep the in-memory IDE usable.
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    workspaceReady,
    workspaceStorageKey,
    files,
    selectedFile,
    selectedNodeId,
    editorContent,
    sandboxClipboard,
    languagePreferenceKey,
    selectedLanguage,
  ]);

  // Wipe AI history & terminal whenever the user switches contest/problem, so
  // the model never sees another prompt history (or files).
  useEffect(() => {
    codeHistoryRef.current = [];
    chatHistoryRef.current = [];
    setAiMessages([]);
    setTerminalOutput([]);
    setCodeMode(false);
    setWalletRemaining(null);
    setEnrollState({ state: 'idle' });
  }, [contestId, currentProblemIndex]);

  // Open the contest wallet on IDE mount. The endpoint is idempotent —
  // calling twice returns the existing wallet rather than erroring — so
  // it's safe to do this for every contest visit. Skip the trip when the
  // user isn't logged in or the contest is non-AI.
  useEffect(() => {
    if (!contestId || !contest) return;
    const aiAllowed = contest.mode === 'vibe' || contest.mode === 'hybrid';
    if (!aiAllowed) {
      setEnrollState({ state: 'idle' });
      return;
    }
    if (!isAuthenticated) {
      setEnrollState({ state: 'unauthenticated' });
      return;
    }
    let cancelled = false;
    setEnrollState({ state: 'pending' });
    enrollInContest(Number(contestId))
      .then((res) => {
        if (cancelled) return;
        setEnrollState({ state: 'ready', remaining: res.remaining_tokens });
        setWalletRemaining(res.remaining_tokens);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof ApiError
          ? `${err.status}: ${err.message}`
          : (err as { message?: string })?.message ?? 'enrollment failed';
        setEnrollState({ state: 'error', message: msg });
      });
    return () => { cancelled = true; };
  }, [contestId, contest, isAuthenticated]);

  useEffect(() => {
    if (!isAiTyping || !codeMode) return;
    const stopAgent = (e: KeyboardEvent) => {
      const isCancelKey = e.key === 'Escape' || (e.ctrlKey && e.key.toLowerCase() === 'c');
      if (!isCancelKey) return;
      e.preventDefault();
      activeAgentAbortRef.current?.abort();
    };
    window.addEventListener('keydown', stopAgent);
    return () => window.removeEventListener('keydown', stopAgent);
  }, [isAiTyping, codeMode]);

  const isVibeMode = contest?.mode === 'vibe' || contest?.mode === 'hybrid';
  const isPureVibeMode = contest?.mode === 'vibe';
  const isServiceProblem =
    currentProblem?.problemType === 'tcp_service' ||
    currentProblem?.problemType === 'http_service';

  const { available: imageLangAvailable, ready: imageLangsReady } = useSandboxLanguages();
  const serviceLanguageIds = useMemo(() => new Set([
    'cpp', 'c', 'python', 'pypy', 'java', 'javascript', 'typescript',
    'go', 'rust', 'pascal', 'moonbit', 'cangjie',
  ]), []);

  // Contest category × toolchain actually present in SANDBOX_IMAGE (when probe works).
  const availableLanguages = useMemo(() => {
    const base = isServiceProblem
      ? languages.filter((l) => serviceLanguageIds.has(l.id))
      : contest ? getLanguagesForCategory(contest.category) : [];
    // Service submissions are Dockerfile-based: the chosen starter controls
    // its own build/run image, so the stdin/stdout sandbox image probe should
    // not hide languages such as C, Pascal, MoonBit, or Cangjie here.
    if (isServiceProblem) return base;
    if (!imageLangsReady || imageLangAvailable == null) return base;
    const filtered = base.filter((l) => imageLangAvailable[l.id] !== false);
    return filtered.length ? filtered : base;
  }, [contest, isServiceProblem, serviceLanguageIds, imageLangsReady, imageLangAvailable]);

  // Keep selection valid when the probe reports a slimmer image than the UI catalog.
  useEffect(() => {
    if (!contest || !availableLanguages.length) return;
    if (!availableLanguages.some((l) => l.id === selectedLanguage)) {
      const preferred = getDefaultLanguageForCategory(contest.category);
      const next =
        availableLanguages.find((l) => l.id === preferred) ?? availableLanguages[0];
      if (next) setSelectedLanguage(next.id);
    }
  }, [contest, availableLanguages, selectedLanguage]);

  // Keep the sandbox clipboard isolated from the user's real OS/browser
  // clipboard. The editor handles copy/cut/paste with an in-memory buffer and
  // stops propagation; anything else is blocked here.
  useEffect(() => {
    const preventDragDrop = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const preventSystemClipboard = (e: ClipboardEvent) => {
      e.preventDefault();
    };

    document.addEventListener('dragover', preventDragDrop);
    document.addEventListener('dragenter', preventDragDrop);
    document.addEventListener('drop', preventDragDrop);
    document.addEventListener('copy', preventSystemClipboard);
    document.addEventListener('paste', preventSystemClipboard);
    document.addEventListener('cut', preventSystemClipboard);

    return () => {
      document.removeEventListener('dragover', preventDragDrop);
      document.removeEventListener('dragenter', preventDragDrop);
      document.removeEventListener('drop', preventDragDrop);
      document.removeEventListener('copy', preventSystemClipboard);
      document.removeEventListener('paste', preventSystemClipboard);
      document.removeEventListener('cut', preventSystemClipboard);
    };
  }, []);

  useEffect(() => {
    if (!contest || authLoading) return;

    let cancelled = false;
    setWorkspaceReady(false);
    const serviceProblem =
      currentProblem?.problemType === 'http_service' ||
      currentProblem?.problemType === 'tcp_service';

    const findDefaultFile = (nodes: FileNode[]): FileNode | null => {
      const preferred = ['app/main.py', 'server.py', 'Dockerfile', 'src/solution.py'];
      for (const path of preferred) {
        const found = findFileByPath(nodes, path);
        if (found) return found;
      }
      for (const node of nodes) {
        if (node.type === 'file' && node.name.includes('solution')) return node;
        if (node.children) {
          const found = findDefaultFile(node.children);
          if (found) return found;
        }
      }
      return null;
    };

    const installFiles = (baseFiles: FileNode[]) => {
      // Inject PROBLEM.md at the top of the tree so the contestant can read
      // the spec without leaving the IDE and the agent can pull the same text.
      const problemMarkdown = buildProblemMarkdown(
        contest.title,
        currentProblem ? [currentProblem] : contest.problems,
      );
      const filesWithProblem: FileNode[] = problemMarkdown
        ? [
            {
              id: 'problem-md',
              name: 'PROBLEM.md',
              type: 'file',
              content: problemMarkdown,
              language: 'markdown',
              isReadOnly: true,
            },
            ...baseFiles,
          ]
        : baseFiles;

      if (cancelled) return;

      const expectedSource =
        currentProblem?.problemType === 'tcp_service'
          ? expectedTcpSourceName(selectedLanguage)
          : null;
      const restored = loadWorkspaceSnapshot(workspaceStorageKey, problemMarkdown, expectedSource);
      if (restored) {
        setFiles(restored.files);
        const selected =
          (restored.selectedFilePath && findFileByPath(restored.files, restored.selectedFilePath)) ||
          (restored.selectedNodeId && findNodeById(restored.files, restored.selectedNodeId)) ||
          findDefaultFile(restored.files);
        if (selected?.type === 'file') {
          setSelectedFile(selected);
          setSelectedNodeId(selected.id);
          setEditorContent(selected.content ?? '');
        } else {
          setSelectedFile(null);
          setSelectedNodeId(selected?.id ?? null);
          setEditorContent('');
        }
        if (restored.sandboxClipboard) setSandboxClipboard(restored.sandboxClipboard);
        activeWorkspaceKeyRef.current = workspaceStorageKey;
        setWorkspaceReady(true);
        return;
      }

      setFiles(filesWithProblem);

      const defaultFile = findDefaultFile(filesWithProblem);
      if (defaultFile) {
        setSelectedFile(defaultFile);
        setSelectedNodeId(defaultFile.id);
        setEditorContent(defaultFile.content || '');
      }
      activeWorkspaceKeyRef.current = workspaceStorageKey;
      setWorkspaceReady(true);
    };

    if (serviceProblem && currentProblem?.problemType === 'tcp_service') {
      installFiles(generateServiceFallbackFiles('tcp_service', selectedLanguage));
    } else if (serviceProblem && currentProblem) {
      fetchProblemStarter(Number(currentProblem.id))
        .then((starter) => {
          const starterFiles = Object.keys(starter.files ?? {}).length
            ? fileTreeFromFlatFiles(starter.files)
            : generateServiceFallbackFiles(currentProblem.problemType ?? 'http_service', selectedLanguage);
          installFiles(starterFiles);
        })
        .catch(() => {
          installFiles(generateServiceFallbackFiles(currentProblem.problemType ?? 'http_service', selectedLanguage));
        });
    } else {
      installFiles(generateSandboxFiles(contest.category, selectedLanguage));
    }

    return () => { cancelled = true; };
  }, [contest, currentProblem, selectedLanguage, workspaceStorageKey, authLoading]);

  useEffect(() => {
    if (!submissionToLoadId) {
      setPendingSubmissionLoad(null);
      loadedSubmissionKeyRef.current = null;
      return;
    }
    if (!currentProblem || authLoading) return;

    let cancelled = false;
    getSubmission(submissionToLoadId)
      .then((submission) => {
        if (cancelled) return;
        if (String(submission.problem_id) !== String(currentProblem.id)) {
          appendTerminal({
            input: `load submission #${submissionToLoadId}`,
            output: `\n[error] Submission #${submissionToLoadId} does not belong to this problem.\n`,
            timestamp: new Date(),
          });
          return;
        }
        setPendingSubmissionLoad(submission);
        if (submission.language && submission.language !== selectedLanguage) {
          setSelectedLanguage(submission.language);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof ApiError
          ? `${err.status}: ${err.message}`
          : (err as { message?: string })?.message ?? 'failed to load submission';
        appendTerminal({
          input: `load submission #${submissionToLoadId}`,
          output: `\n[error] ${msg}\n`,
          timestamp: new Date(),
        });
      });

    return () => { cancelled = true; };
  }, [submissionToLoadId, currentProblem?.id, authLoading]);

  useEffect(() => {
    if (!pendingSubmissionLoad || !contest || !currentProblem || !workspaceStorageKey) return;
    if (pendingSubmissionLoad.language && pendingSubmissionLoad.language !== selectedLanguage) return;
    const loadKey = `${workspaceStorageKey}:submission:${pendingSubmissionLoad.id}`;
    if (loadedSubmissionKeyRef.current === loadKey) return;

    installSubmissionWorkspace(pendingSubmissionLoad);
    loadedSubmissionKeyRef.current = loadKey;
    setPendingSubmissionLoad(null);
    appendTerminal({
      input: `load submission #${pendingSubmissionLoad.id}`,
      output: `\nLoaded submission #${pendingSubmissionLoad.id} (${pendingSubmissionLoad.language || selectedLanguage}) into the IDE.\n`,
      timestamp: new Date(),
    });
  }, [pendingSubmissionLoad, contest, currentProblem, workspaceStorageKey, selectedLanguage]);

  const handleFileSelect = (node: FileNode) => {
    const liveTree = commitEditorBuffer();
    persistWorkspaceSnapshot(liveTree);
    setSelectedNodeId(node.id);
    if (node.type === 'file') {
      setSelectedFile(node);
      setEditorContent(node.content || '');
    }
  };

  const handleFolderToggle = (node: FileNode) => {
    commitEditorBuffer();
    setSelectedNodeId(node.id);
    const updateNode = (nodes: FileNode[]): FileNode[] => {
      return nodes.map(n => {
        if (n.id === node.id) {
          return { ...n, isOpen: !n.isOpen };
        }
        if (n.children) {
          return { ...n, children: updateNode(n.children) };
        }
        return n;
      });
    };
    setFiles(updateNode(files));
  };

  const handleEditorChange = (nextContent: string) => {
    setEditorContent(nextContent);
    if (!selectedFile) return;
    const path = pathFromTree(fsRef.current, selectedFile.id);
    if (!path) return;
    const liveTree = updateFileContent(fsRef.current, path, nextContent);
    fsRef.current = liveTree;
    setFiles(liveTree);
    persistWorkspaceSnapshot(liveTree, selectedFile, nextContent);
  };

  const handleCreateFile = () => {
    const name = window.prompt('New file name');
    if (!isValidEntryName(name)) return;
    mutateFilesWithLiveBuffer((tree) => addNodeToTarget(tree, {
      id: `file:${Date.now()}:${name}`,
      name,
      type: 'file',
      content: '',
      language: fileLanguage(name),
    }));
  };

  const handleCreateFolder = () => {
    const name = window.prompt('New folder name');
    if (!isValidEntryName(name)) return;
    mutateFilesWithLiveBuffer((tree) => addNodeToTarget(tree, {
      id: `folder:${Date.now()}:${name}`,
      name,
      type: 'folder',
      isOpen: true,
      children: [],
    }));
  };

  const handleRenameNode = () => {
    const node = selectedNodeId ? findNodeById(fsRef.current, selectedNodeId) : null;
    if (!node || node.isReadOnly) return;
    const nextName = window.prompt('Rename to', node.name);
    if (!isValidEntryName(nextName) || nextName === node.name) return;
    mutateFilesWithLiveBuffer((tree) => renameNodeById(tree, node.id, nextName));
  };

  const handleDeleteNode = () => {
    const node = selectedNodeId ? findNodeById(fsRef.current, selectedNodeId) : null;
    if (!node || node.isReadOnly) return;
    if (!window.confirm(`Delete ${node.name}?`)) return;
    mutateFilesWithLiveBuffer((tree) => deleteNodeById(tree, node.id));
  };

  const handleCopyNode = () => {
    const node = selectedNodeId ? findNodeById(fsRef.current, selectedNodeId) : null;
    if (!node) return;
    setFileClipboard(cloneNode(node));
  };

  const handlePasteNode = () => {
    if (!fileClipboard) return;
    mutateFilesWithLiveBuffer((tree) => addNodeToTarget(tree, cloneNode(fileClipboard, true)));
  };

  const handleLoadStarter = async () => {
    if (!contest || !currentProblem) return;
    if (!window.confirm('Replace this sandbox with the latest starter files?')) return;

    const serviceProblem =
      currentProblem.problemType === 'http_service' ||
      currentProblem.problemType === 'tcp_service';
    let baseFiles: FileNode[];
    if (serviceProblem && currentProblem.problemType === 'tcp_service') {
      baseFiles = generateServiceFallbackFiles('tcp_service', selectedLanguage);
    } else if (serviceProblem) {
      try {
        const starter = await fetchProblemStarter(Number(currentProblem.id));
        baseFiles = Object.keys(starter.files ?? {}).length
          ? fileTreeFromFlatFiles(starter.files)
          : generateServiceFallbackFiles(currentProblem.problemType ?? 'http_service', selectedLanguage);
      } catch {
        baseFiles = generateServiceFallbackFiles(currentProblem.problemType ?? 'http_service', selectedLanguage);
      }
    } else {
      baseFiles = generateSandboxFiles(contest.category, selectedLanguage);
    }

    if (workspaceStorageKey) localStorage.removeItem(workspaceStorageKey);
    const next = withProblemMarkdown(baseFiles);
    setFiles(next);
    const defaultFile = findDefaultFile(next);
    setSelectedFile(defaultFile);
    setSelectedNodeId(defaultFile?.id ?? null);
    setEditorContent(defaultFile?.content ?? '');
    activeWorkspaceKeyRef.current = workspaceStorageKey;
    setWorkspaceReady(true);
  };

  // Apply an edit emitted by the agent's `write_file` tool: refresh both the
  // file tree and the editor view if the user happens to be looking at it.
  const applyAgentEdit = (path: string, content: string) => {
    setFiles((prevFiles) => updateFileContent(prevFiles, path, content));
    setSelectedFile((prev) => {
      if (!prev) return prev;
      const fullPath = pathFromTree(fsRef.current, prev.id);
      if (fullPath === path) {
        setEditorContent(content);
        return { ...prev, content };
      }
      return prev;
    });
  };

  // Append (or replace the last) terminal block as the agent streams. Each
  // call is keyed by `key` so concurrent streams don't interleave.
  const appendTerminal = (cmd: TerminalCommand) => {
    setTerminalOutput((prev) => [...prev, cmd]);
    setTimeout(() => {
      terminalRef.current?.scrollTo(0, terminalRef.current.scrollHeight ?? 0);
    }, 50);
  };

  const updateLastTerminal = (mut: (cmd: TerminalCommand) => TerminalCommand) => {
    setTerminalOutput((prev) => {
      if (prev.length === 0) return prev;
      const next = [...prev];
      next[next.length - 1] = mut(next[next.length - 1]);
      return next;
    });
  };

  const stopActiveAgent = () => {
    activeAgentAbortRef.current?.abort();
  };

  /**
   * Real `code` terminal mode — runs the agent loop with file-aware tools.
   * Errors (auth, wallet empty, allowlist, upstream) surface as a single red
   * line inside the same terminal block so the contestant doesn't lose focus.
   */
  const handleAIInTerminal = async (prompt: string) => {
    if (!contestId || !contest) return;
    if (!isAuthenticated) {
      appendTerminal({ input: `> ${prompt}`, output: '\n[error] Sign in first to use the agent.\n', timestamp: new Date() });
      return;
    }

    // If the IDE mount enrollment hasn't finished yet (or failed earlier),
    // try one more time before contacting the gateway. This makes the very
    // first turn after page load reliable instead of bubbling up a confusing
    // "404 Not registered" error from the SSE stream.
    if (enrollState.state !== 'ready') {
      try {
        const res = await enrollInContest(Number(contestId));
        setEnrollState({ state: 'ready', remaining: res.remaining_tokens });
        setWalletRemaining(res.remaining_tokens);
      } catch (err) {
        const msg = err instanceof ApiError ? `${err.status}: ${err.message}` : String(err);
        appendTerminal({
          input: `> ${prompt}`,
          output: `\n[error] cannot open contest wallet — ${msg}\n`,
          timestamp: new Date(),
        });
        return;
      }
    }

    // Open a new turn in the terminal and reset the streamed-text buffer.
    appendTerminal({ input: `> ${prompt}`, output: '', timestamp: new Date() });
    setAgentTokenUsage({ prompt: 0, completion: 0, total: 0 });
    setIsAiTyping(true);
    const controller = new AbortController();
    activeAgentAbortRef.current = controller;

    const layout = listFilesShort(fsRef.current);
    const focus = selectedFile ? pathFromTree(fsRef.current, selectedFile.id) : null;

    if (codeHistoryRef.current.length === 0) {
      codeHistoryRef.current.push({
        role: 'system',
        content: buildSystemPrompt(
          layout,
          focus,
          currentProblem?.title ?? null,
          'build',
          selectedLanguage,
        ),
      });
    }
    codeHistoryRef.current.push({ role: 'user', content: prompt });

    let sawAgentOutput = false;
    let billedPromptTokens = 0;
    let billedCompletionTokens = 0;
    try {
      await runAgent(
        {
          contestId: Number(contestId),
          model: selectedModel,
          messages: codeHistoryRef.current,
          fsRef: { current: fsRef.current },
          applyEdit: applyAgentEdit,
          mode: 'build',
          defaultLanguage: selectedLanguage,
          signal: controller.signal,
        },
        {
          onText: (delta) => {
            sawAgentOutput = true;
            updateLastTerminal((cmd) => ({ ...cmd, output: (cmd.output || '') + delta }));
          },
          onTool: (call, args) => {
            sawAgentOutput = true;
            const argSummary = formatToolArgs(call.function.name, args);
            updateLastTerminal((cmd) => ({
              ...cmd,
              output: (cmd.output || '') + `\n\x01tool\x01${call.function.name}${argSummary}\x01\n`,
            }));
          },
          onToolResult: (_, name, result, ok) => {
            const tag = ok ? '✓' : '✗';
            const head = result.split('\n').slice(0, 3).join('\n');
            updateLastTerminal((cmd) => ({
              ...cmd,
              output: (cmd.output || '') + `  ${tag} ${name}\n${indent(head, '    ')}\n`,
            }));
          },
          onUsage: ({ promptTokens, completionTokens, remainingTokens }) => {
            billedPromptTokens += promptTokens;
            billedCompletionTokens += completionTokens;
            setAgentTokenUsage({
              prompt: billedPromptTokens,
              completion: billedCompletionTokens,
              total: billedPromptTokens + billedCompletionTokens,
            });
            if (typeof remainingTokens === 'number') setWalletRemaining(remainingTokens);
          },
          onUsageProgress: (usage) => {
            setAgentTokenUsage({
              prompt: billedPromptTokens + usage.prompt_tokens,
              completion: billedCompletionTokens + usage.completion_tokens,
              total: billedPromptTokens + billedCompletionTokens + usage.total_tokens,
            });
            if (typeof usage.remaining_tokens === 'number') {
              setWalletRemaining(usage.remaining_tokens);
            }
          },
          onLog: (line) => {
            updateLastTerminal((cmd) => ({
              ...cmd,
              output: (cmd.output || '') + `\n${line}\n`,
            }));
          },
        },
      );
      if (!sawAgentOutput) {
        updateLastTerminal((cmd) => ({
          ...cmd,
          output: (cmd.output || '') +
            '\n[error] The model returned no text or tool calls. Please retry or choose another model.\n',
        }));
      } else {
        updateLastTerminal((cmd) => ({ ...cmd, output: (cmd.output || '') + '\n' }));
      }
    } catch (err) {
      if (controller.signal.aborted) {
        updateLastTerminal((cmd) => ({
          ...cmd,
          output: (cmd.output || '') + '\n[agent] paused by user.\n',
        }));
        return;
      }
      const e = err as StreamError;
      const status = e?.status;
      const detail = e?.message || 'unknown error';
      updateLastTerminal((cmd) => ({
        ...cmd,
        output: (cmd.output || '') + `\n[error ${status ?? ''}] ${detail}\n`,
      }));
    } finally {
      if (activeAgentAbortRef.current === controller) {
        activeAgentAbortRef.current = null;
      }
      setIsAiTyping(false);
    }
  };

  const handleTerminalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;

    const command = terminalInput.trim();
    let output = '';

    // Handle "code" command - launch VibeArena Code AI in terminal
    if (command === 'code' || command.startsWith('code ')) {
      if (!isVibeMode) {
        output = t('ide.codeCommand.notAvailable');
      } else {
        const prompt = command.length > 5 ? command.substring(5).trim() : '';
        output = t('ide.codeCommand.launching');
        
        setTerminalOutput(prev => [...prev, {
          input: command,
          output,
          timestamp: new Date()
        }]);
        setTerminalInput('');
        setCodeMode(true);
        setTerminalExpanded(true);
        
        // If there's an initial prompt, process it
        if (prompt) {
          setTimeout(() => {
            handleAIInTerminal(prompt);
          }, 500);
        }
        
        setTimeout(() => {
          terminalRef.current?.scrollTo(0, terminalRef.current.scrollHeight);
        }, 100);
        return;
      }
    }
    // Exit code mode
    if (codeMode && (command === 'exit' || command === 'quit' || command === '/exit')) {
      setCodeMode(false);
      output = t('ide.codeCommand.exited');
      setTerminalOutput(prev => [...prev, {
        input: command,
        output,
        timestamp: new Date()
      }]);
      setTerminalInput('');
      setTimeout(() => {
        terminalRef.current?.scrollTo(0, terminalRef.current.scrollHeight);
      }, 100);
      return;
    }
    // In code mode, all input goes to AI
    if (codeMode) {
      handleAIInTerminal(command);
      setTerminalInput('');
      return;
    }
    // Simulate terminal commands
    else if (command.startsWith('python') || command.startsWith('python3')) {
      output = `Running ${command}...\n[Output would appear here]\nProcess exited with code 0`;
    } else if (command === 'ls') {
      output = 'src/  tests/  data/  README.md';
    } else if (command === 'pwd') {
      output = '/workspace/contest';
    } else if (command.startsWith('cat ')) {
      output = '[File contents would appear here]';
    } else if (command === 'clear') {
      setTerminalOutput([]);
      setTerminalInput('');
      return;
    } else if (command === 'help') {
      const codeHint = isVibeMode ? `\n  code [prompt]  - ${t('ide.codeCommand.help')}` : '';
      output = `${t('ide.terminalHelp.title')}
  python3 <file>  - ${t('ide.terminalHelp.run')}
  ls              - ${t('ide.terminalHelp.test')}
  pwd             - ${t('ide.terminalHelp.submit')}
  cat <file>      - ${t('ide.terminalHelp.clear')}
  clear           - ${t('ide.terminalHelp.clear')}
  help            - ${t('ide.terminalHelp.help')}${codeHint}`;
    } else {
      output = `bash: ${command.split(' ')[0]}: command not found`;
    }

    setTerminalOutput(prev => [...prev, {
      input: command,
      output,
      timestamp: new Date()
    }]);
    setTerminalInput('');
    
    setTimeout(() => {
      terminalRef.current?.scrollTo(0, terminalRef.current.scrollHeight);
    }, 100);
  };

  /**
   * Side-panel chat — no tools, just streaming Q&A with current-file context.
   * Cheaper than the agent because the model doesn't have to plan tool calls.
   */
  const handleAISubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim() || isAiTyping || !contestId || !contest) return;
    const prompt = aiInput.trim();

    const userMessage: AIMessage = {
      id: `u-${Date.now()}`, role: 'user', content: prompt, timestamp: new Date(),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const assistantSeed: AIMessage = {
      id: assistantId, role: 'assistant', content: '', timestamp: new Date(),
    };
    setAiMessages((prev) => [...prev, userMessage, assistantSeed]);
    setAiInput('');
    setAgentTokenUsage({ prompt: 0, completion: 0, total: 0 });
    setIsAiTyping(true);

    // Mirror the terminal's enroll-on-demand guard so the side panel doesn't
    // crash on a fresh visit when the IDE-mount enrollment hadn't run yet.
    if (isAuthenticated && enrollState.state !== 'ready') {
      try {
        const res = await enrollInContest(Number(contestId));
        setEnrollState({ state: 'ready', remaining: res.remaining_tokens });
        setWalletRemaining(res.remaining_tokens);
      } catch (err) {
        const msg = err instanceof ApiError ? `${err.status}: ${err.message}` : String(err);
        setAiMessages((prev) => prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: `[error] cannot open contest wallet — ${msg}` }
            : m
        ));
        setIsAiTyping(false);
        return;
      }
    } else if (!isAuthenticated) {
      setAiMessages((prev) => prev.map((m) =>
        m.id === assistantId
          ? { ...m, content: '[error] Sign in first to chat with VibeArena Code.' }
          : m
      ));
      setIsAiTyping(false);
      return;
    }

    // Lazy-seed the chat history with a problem-context system prompt the
    // first time the user opens a turn. We don't ship the whole file tree
    // here — just the focused file, to keep prompt cost low.
    if (chatHistoryRef.current.length === 0) {
      const focus = selectedFile ? pathFromTree(fsRef.current, selectedFile.id) : null;
      const sys = [
        'You are VibeArena Code, a helpful coding tutor for an algorithm contest.',
        'Reply concisely (≤ 6 sentences) unless asked for more.',
        'Never reveal hidden test cases or judge internals.',
        currentProblem?.title ? `Current problem: ${currentProblem.title}` : '',
        focus ? `User is editing: ${focus}` : '',
        focus && editorContent
          ? `Current editor buffer:\n\`\`\`\n${editorContent.slice(0, 4000)}\n\`\`\``
          : '',
      ].filter(Boolean).join('\n');
      chatHistoryRef.current.push({ role: 'system', content: sys });
    }
    chatHistoryRef.current.push({ role: 'user', content: prompt });

    try {
      const result = await streamChat(
        {
          contest_id: Number(contestId),
          model: selectedModel ?? undefined,
          messages: chatHistoryRef.current,
        },
        (e) => {
          if (e.textDelta) {
            setAiMessages((prev) => prev.map((m) =>
              m.id === assistantId ? { ...m, content: m.content + e.textDelta! } : m
            ));
          }
          if (e.reasoningDelta) {
            setAiMessages((prev) => prev.map((m) =>
              m.id === assistantId
                ? { ...m, reasoning: (m.reasoning ?? '') + e.reasoningDelta! }
                : m
            ));
          }
          if (e.usageDelta) {
            setAgentTokenUsage({
              prompt: e.usageDelta.prompt_tokens,
              completion: e.usageDelta.completion_tokens,
              total: e.usageDelta.total_tokens,
            });
            if (typeof e.usageDelta.remaining_tokens === 'number') {
              setWalletRemaining(e.usageDelta.remaining_tokens);
            }
          }
          setTimeout(() => {
            aiChatRef.current?.scrollTo(0, aiChatRef.current.scrollHeight ?? 0);
          }, 50);
        }
      );
      chatHistoryRef.current.push({ role: 'assistant', content: result.content });
      if (typeof result.remainingTokens === 'number') setWalletRemaining(result.remainingTokens);
    } catch (err) {
      const e = err as StreamError;
      setAiMessages((prev) => prev.map((m) =>
        m.id === assistantId
          ? { ...m, content: m.content + `\n\n[error ${e?.status ?? ''}] ${e?.message || 'request failed'}` }
          : m
      ));
    } finally {
      setIsAiTyping(false);
    }
  };

  // ---------------------------------------------------------------------
  // Helpers — pure, file-tree only (no React state).
  // ---------------------------------------------------------------------

  function listFilesShort(tree: FsTree, prefix = ''): string {
    const out: string[] = [];
    for (const n of tree) {
      const here = prefix ? `${prefix}/${n.name}` : n.name;
      if (n.type === 'file') out.push(`- ${here}`);
      else if (n.children) out.push(listFilesShort(n.children, here));
    }
    return out.join('\n');
  }

  function pathFromTree(tree: FsTree, id: string, prefix = ''): string | null {
    for (const n of tree) {
      const here = prefix ? `${prefix}/${n.name}` : n.name;
      if (n.id === id) return here;
      if (n.children) {
        const found = pathFromTree(n.children, id, here);
        if (found) return found;
      }
    }
    return null;
  }

  function updateFileContent(tree: FsTree, path: string, content: string, prefix = ''): FsTree {
    return tree.map((n) => {
      const here = prefix ? `${prefix}/${n.name}` : n.name;
      if (n.type === 'file' && here === path) {
        return { ...n, content };
      }
      if (n.type === 'folder' && n.children) {
        return { ...n, children: updateFileContent(n.children, path, content, here) };
      }
      return n;
    });
  }

  function withProblemMarkdown(baseFiles: FileNode[]): FileNode[] {
    if (!contest) return baseFiles;
    const problemMarkdown = buildProblemMarkdown(
      contest.title,
      currentProblem ? [currentProblem] : contest.problems,
    );
    if (!problemMarkdown) return baseFiles;
    return [
      {
        id: 'problem-md',
        name: 'PROBLEM.md',
        type: 'file',
        content: problemMarkdown,
        language: 'markdown',
        isReadOnly: true,
      },
      ...baseFiles,
    ];
  }

  function findDefaultFile(nodes: FileNode[]): FileNode | null {
    const preferred = ['app/main.py', 'server.py', 'Dockerfile', 'src/solution.py'];
    for (const path of preferred) {
      const found = findFileByPath(nodes, path);
      if (found) return found;
    }
    for (const node of nodes) {
      if (node.type === 'file' && node.name.includes('solution')) return node;
      if (node.children) {
        const found = findDefaultFile(node.children);
        if (found) return found;
      }
    }
    return null;
  }

  function loadWorkspaceSnapshot(
    key: string | null,
    freshProblemMarkdown: string,
    expectedSourceName: string | null = null,
  ): {
    files: FsTree;
    selectedFilePath?: string | null;
    selectedNodeId?: string | null;
    sandboxClipboard?: string;
  } | null {
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        version?: number;
        files?: FsTree;
        selectedFilePath?: string | null;
        selectedNodeId?: string | null;
        sandboxClipboard?: string;
      };
      if (parsed.version !== 1 || !Array.isArray(parsed.files)) return null;
      if (expectedSourceName && !findFileByPath(parsed.files, expectedSourceName)) return null;
      return {
        files: refreshProblemMarkdown(parsed.files, freshProblemMarkdown),
        selectedFilePath: parsed.selectedFilePath,
        selectedNodeId: parsed.selectedNodeId,
        sandboxClipboard: parsed.sandboxClipboard,
      };
    } catch {
      return null;
    }
  }

  function refreshProblemMarkdown(tree: FsTree, markdown: string): FsTree {
    if (!markdown) return tree;
    const next = tree.filter((n) => n.id !== 'problem-md' && n.name !== 'PROBLEM.md');
    return [
      {
        id: 'problem-md',
        name: 'PROBLEM.md',
        type: 'file',
        content: markdown,
        language: 'markdown',
        isReadOnly: true,
      },
      ...next,
    ];
  }

  function findNodeById(tree: FsTree, id: string): FileNode | null {
    for (const n of tree) {
      if (n.id === id) return n;
      if (n.type === 'folder' && n.children) {
        const found = findNodeById(n.children, id);
        if (found) return found;
      }
    }
    return null;
  }

  function isValidEntryName(name: string | null): name is string {
    const n = (name ?? '').trim();
    return n.length > 0 && !n.includes('/') && !n.includes('\\') && n !== '.' && n !== '..';
  }

  function mutateFilesWithLiveBuffer(mutator: (tree: FsTree) => FsTree) {
    const liveTree = overlayEditorBuffer(fsRef.current);
    const next = mutator(liveTree);
    setFiles(next);
    const stillSelected = selectedFile ? findNodeById(next, selectedFile.id) : null;
    if (stillSelected?.type === 'file') {
      setSelectedFile(stillSelected);
      setEditorContent(stillSelected.content ?? '');
    } else if (selectedFile) {
      setSelectedFile(null);
      setEditorContent('');
    }
  }

  function selectedTargetFolderId(tree: FsTree): string | null {
    const selected = selectedNodeId ? findNodeById(tree, selectedNodeId) : null;
    if (selected?.type === 'folder') return selected.id;
    return null;
  }

  function addNodeToTarget(tree: FsTree, node: FileNode): FsTree {
    const targetFolderId = selectedTargetFolderId(tree);
    if (!targetFolderId) {
      return appendUniqueNode(tree, node);
    }
    const walk = (nodes: FsTree): FsTree => nodes.map((n) => {
      if (n.id === targetFolderId && n.type === 'folder') {
        return { ...n, isOpen: true, children: appendUniqueNode(n.children ?? [], node) };
      }
      if (n.type === 'folder' && n.children) {
        return { ...n, children: walk(n.children) };
      }
      return n;
    });
    return walk(tree);
  }

  function appendUniqueNode(siblings: FileNode[], node: FileNode): FileNode[] {
    const name = uniqueName(siblings, node.name);
    return [...siblings, { ...node, id: `${node.id}:${Date.now()}`, name }];
  }

  function uniqueName(siblings: FileNode[], desired: string): string {
    const names = new Set(siblings.map((n) => n.name));
    if (!names.has(desired)) return desired;
    const dot = desired.lastIndexOf('.');
    const base = dot > 0 ? desired.slice(0, dot) : desired;
    const ext = dot > 0 ? desired.slice(dot) : '';
    for (let i = 2; ; i += 1) {
      const candidate = `${base} copy ${i}${ext}`;
      if (!names.has(candidate)) return candidate;
    }
  }

  function renameNodeById(tree: FsTree, id: string, nextName: string): FsTree {
    const walk = (nodes: FsTree): FsTree => nodes.map((n) => {
      if (n.id === id) {
        return { ...n, name: uniqueName(nodes.filter((s) => s.id !== id), nextName), language: n.type === 'file' ? fileLanguage(nextName) : n.language };
      }
      if (n.type === 'folder' && n.children) {
        return { ...n, children: walk(n.children) };
      }
      return n;
    });
    return walk(tree);
  }

  function deleteNodeById(tree: FsTree, id: string): FsTree {
    const walk = (nodes: FsTree): FsTree => nodes
      .filter((n) => n.id !== id)
      .map((n) => n.type === 'folder' && n.children ? { ...n, children: walk(n.children) } : n);
    return walk(tree);
  }

  function cloneNode(node: FileNode, freshIds = false): FileNode {
    const suffix = freshIds ? `:${Date.now()}:${Math.random().toString(16).slice(2)}` : '';
    return {
      ...node,
      id: `${node.id}${suffix}`,
      children: node.children?.map((child) => cloneNode(child, freshIds)),
    };
  }

  function findFileByPath(tree: FsTree, path: string, prefix = ''): FileNode | null {
    for (const n of tree) {
      const here = prefix ? `${prefix}/${n.name}` : n.name;
      if (n.type === 'file' && here === path) return n;
      if (n.type === 'folder' && n.children) {
        const found = findFileByPath(n.children, path, here);
        if (found) return found;
      }
    }
    return null;
  }

  function flattenEditableFiles(tree: FsTree, prefix = ''): Record<string, string> {
    const out: Record<string, string> = {};
    for (const n of tree) {
      const here = prefix ? `${prefix}/${n.name}` : n.name;
      if (n.type === 'file') {
        if (!n.isReadOnly) out[here] = n.content ?? '';
      } else if (n.children) {
        Object.assign(out, flattenEditableFiles(n.children, here));
      }
    }
    return out;
  }

  function overlayEditorBuffer(tree: FsTree): FsTree {
    if (!selectedFile) return tree;
    const path = pathFromTree(tree, selectedFile.id);
    return path ? updateFileContent(tree, path, editorContent) : tree;
  }

  function commitEditorBuffer(): FsTree {
    const liveTree = overlayEditorBuffer(fsRef.current);
    fsRef.current = liveTree;
    setFiles(liveTree);
    return liveTree;
  }

  function installSubmissionWorkspace(submission: Submission) {
    if (!contest || !currentProblem || !workspaceStorageKey) return;

    const submittedFiles = submission.files ?? {};
    let baseFiles: FileNode[];
    if (Object.keys(submittedFiles).length > 0) {
      baseFiles = fileTreeFromFlatFiles(submittedFiles);
    } else {
      const serviceProblem =
        currentProblem.problemType === 'http_service' ||
        currentProblem.problemType === 'tcp_service';
      if (serviceProblem) {
        baseFiles = generateServiceFallbackFiles(
          currentProblem.problemType ?? 'http_service',
          submission.language || selectedLanguage,
        );
      } else {
        baseFiles = generateSandboxFiles(contest.category, submission.language || selectedLanguage);
      }

      const targetFile = findDefaultFile(baseFiles);
      const targetPath = targetFile ? pathFromTree(baseFiles, targetFile.id) : null;
      if (targetPath && submission.code) {
        baseFiles = updateFileContent(baseFiles, targetPath, submission.code);
      }
    }

    const nextFiles = withProblemMarkdown(baseFiles);
    const nextSelectedFile = findDefaultFile(nextFiles);
    const nextSelectedPath = nextSelectedFile ? pathFromTree(nextFiles, nextSelectedFile.id) : null;
    const nextEditorContent = nextSelectedFile?.content ?? '';

    fsRef.current = nextFiles;
    setFiles(nextFiles);
    setSelectedFile(nextSelectedFile);
    setSelectedNodeId(nextSelectedFile?.id ?? null);
    setEditorContent(nextEditorContent);
    activeWorkspaceKeyRef.current = workspaceStorageKey;
    setWorkspaceReady(true);

    try {
      localStorage.setItem(workspaceStorageKey, JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        files: nextFiles,
        selectedFilePath: nextSelectedPath,
        selectedNodeId: nextSelectedFile?.id ?? null,
        editorContent: nextEditorContent,
        sandboxClipboard,
      }));
      if (languagePreferenceKey) {
        localStorage.setItem(languagePreferenceKey, submission.language || selectedLanguage);
      }
    } catch {
      // Storage can be unavailable; the loaded submission still remains in memory.
    }
  }

  function persistWorkspaceSnapshot(
    tree: FsTree = fsRef.current,
    file: FileNode | null = selectedFile,
    content: string = editorContent,
  ) {
    if (!workspaceReady || !workspaceStorageKey || tree.length === 0) return;
    if (activeWorkspaceKeyRef.current !== workspaceStorageKey) return;
    try {
      const selectedPath = file ? pathFromTree(tree, file.id) : null;
      localStorage.setItem(workspaceStorageKey, JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        files: tree,
        selectedFilePath: selectedPath,
        selectedNodeId,
        editorContent: content,
        sandboxClipboard,
      }));
      if (languagePreferenceKey) {
        localStorage.setItem(languagePreferenceKey, selectedLanguage);
      }
    } catch {
      // Storage can be unavailable; the in-memory IDE should still work.
    }
  }

  function fileLanguage(name: string): string {
    if (name === 'Dockerfile') return 'dockerfile';
    if (name.endsWith('.py')) return 'python';
    if (name.endsWith('.cpp') || name.endsWith('.cc') || name.endsWith('.cxx')) return 'cpp';
    if (name.endsWith('.c')) return 'c';
    if (name.endsWith('.go')) return 'go';
    if (name.endsWith('.rs')) return 'rust';
    if (name.endsWith('.js')) return 'javascript';
    if (name.endsWith('.java')) return 'java';
    if (name.endsWith('.json')) return 'json';
    if (name.endsWith('.md')) return 'markdown';
    if (name.endsWith('.sh')) return 'shell';
    if (name.endsWith('.txt')) return 'plaintext';
    if (name.endsWith('.yml') || name.endsWith('.yaml')) return 'yaml';
    return 'plaintext';
  }

  function fileTreeFromFlatFiles(flat: Record<string, string>): FileNode[] {
    const root: FileNode[] = [];

    for (const [rawPath, content] of Object.entries(flat).sort(([a], [b]) => a.localeCompare(b))) {
      const parts = rawPath.split('/').filter(Boolean);
      let prefix = '';
      let children = root;
      for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        const here = prefix ? `${prefix}/${part}` : part;
        if (i === parts.length - 1) {
          children.push({
            id: `starter:${here}`,
            name: part,
            type: 'file',
            content,
            language: fileLanguage(part),
          });
        } else {
          let folder = children.find((n) => n.type === 'folder' && n.name === part);
          if (!folder) {
            folder = {
              id: `folder:${here}`,
              name: part,
              type: 'folder',
              isOpen: true,
              children: [],
            };
            children.push(folder);
          }
          prefix = here;
          children = folder.children ?? [];
        }
      }
    }
    return root;
  }

  function generateServiceFallbackFiles(problemType: string, language = selectedLanguage): FileNode[] {
    if (problemType === 'tcp_service') {
      return fileTreeFromFlatFiles(generateTcpServiceStarter(language));
    }

    const health =
      `from fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get("/healthz")\ndef healthz():\n    return {"ok": True}\n`;
    const files: Record<string, string> = {
      Dockerfile: 'FROM python:3.11-slim\nWORKDIR /app\nCOPY requirements.txt /app/requirements.txt\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY app /app/app\nEXPOSE 8080\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]\n',
      'requirements.txt': 'fastapi\nuvicorn[standard]\n',
      'app/main.py': health,
    };
    return fileTreeFromFlatFiles(files);
  }

  function expectedTcpSourceName(language: string): string {
    if (language === 'cpp') return 'server.cpp';
    if (language === 'c') return 'server.c';
    if (language === 'go') return 'server.go';
    if (language === 'rust') return 'server.rs';
    if (language === 'java') return 'Server.java';
    if (language === 'javascript') return 'server.js';
    if (language === 'typescript') return 'server.ts';
    if (language === 'pascal') return 'server.pas';
    if (language === 'moonbit') return 'server.mbt';
    if (language === 'cangjie') return 'server.cj';
    return 'server.py';
  }

  function generateTcpServiceStarter(language: string): Record<string, string> {
    if (language === 'cpp') {
      return {
        Dockerfile: `FROM gcc:13-bookworm AS build
WORKDIR /build
COPY server.cpp /build/server.cpp
RUN g++ -O2 -std=c++17 -pthread -o server server.cpp

FROM debian:bookworm-slim
COPY --from=build /build/server /app/server
EXPOSE 8080
CMD ["/app/server"]
`,
        'server.cpp': `#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <cctype>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

using namespace std;

static bool read_line(int fd, string& line) {
    line.clear();
    char c;
    while (recv(fd, &c, 1, 0) == 1) {
        if (c == '\\r') {
            recv(fd, &c, 1, 0);
            return true;
        }
        line.push_back(c);
    }
    return false;
}

static bool read_exact(int fd, string& out, int n) {
    out.assign(n, '\\0');
    int got = 0;
    while (got < n) {
        int r = recv(fd, out.data() + got, n - got, 0);
        if (r <= 0) return false;
        got += r;
    }
    char crlf[2];
    return recv(fd, crlf, 2, 0) == 2;
}

static bool read_command(int fd, vector<string>& args) {
    string line;
    if (!read_line(fd, line) || line.empty() || line[0] != '*') return false;
    int n = stoi(line.substr(1));
    args.clear();
    for (int i = 0; i < n; ++i) {
        if (!read_line(fd, line) || line.empty() || line[0] != '$') return false;
        int len = stoi(line.substr(1));
        string value;
        if (!read_exact(fd, value, len)) return false;
        args.push_back(value);
    }
    return true;
}

static void send_all(int fd, const string& s) {
    const char* p = s.data();
    size_t left = s.size();
    while (left) {
        ssize_t n = send(fd, p, left, MSG_NOSIGNAL);
        if (n <= 0) return;
        p += n;
        left -= n;
    }
}

int main() {
    int srv = socket(AF_INET, SOCK_STREAM, 0);
    int yes = 1;
    setsockopt(srv, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons(8080);
    bind(srv, reinterpret_cast<sockaddr*>(&addr), sizeof(addr));
    listen(srv, 128);

    unordered_map<string, string> store;
    while (true) {
        int fd = accept(srv, nullptr, nullptr);
        if (fd < 0) continue;
        vector<string> args;
        while (read_command(fd, args)) {
            string cmd = args.empty() ? "" : args[0];
            for (char& ch : cmd) ch = static_cast<char>(toupper(ch));
            if (cmd == "PING") {
                send_all(fd, "+PONG\\r\\n");
            } else if (cmd == "SET" && args.size() >= 3) {
                store[args[1]] = args[2];
                send_all(fd, "+OK\\r\\n");
            } else if (cmd == "GET" && args.size() >= 2) {
                auto it = store.find(args[1]);
                if (it == store.end()) send_all(fd, "$-1\\r\\n");
                else send_all(fd, "$" + to_string(it->second.size()) + "\\r\\n" + it->second + "\\r\\n");
            } else if (cmd == "DEL" && args.size() >= 2) {
                int removed = store.erase(args[1]) ? 1 : 0;
                send_all(fd, ":" + to_string(removed) + "\\r\\n");
            } else {
                send_all(fd, "-ERR unknown command\\r\\n");
            }
        }
        close(fd);
    }
}
`,
      };
    }

    if (language === 'go') {
      return {
        Dockerfile: `FROM golang:1.23-bookworm AS build
WORKDIR /build
COPY server.go /build/server.go
RUN go build -o server server.go

FROM debian:bookworm-slim
COPY --from=build /build/server /app/server
EXPOSE 8080
CMD ["/app/server"]
`,
        'server.go': `package main

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
)

var store = map[string]string{}

func readCommand(r *bufio.Reader) ([]string, error) {
	line, err := r.ReadString('\\n')
	if err != nil || len(line) == 0 || line[0] != '*' {
		return nil, err
	}
	n, _ := strconv.Atoi(strings.TrimSpace(line[1:]))
	args := make([]string, 0, n)
	for i := 0; i < n; i++ {
		head, err := r.ReadString('\\n')
		if err != nil || len(head) == 0 || head[0] != '$' {
			return nil, err
		}
		l, _ := strconv.Atoi(strings.TrimSpace(head[1:]))
		buf := make([]byte, l+2)
		if _, err := io.ReadFull(r, buf); err != nil {
			return nil, err
		}
		args = append(args, string(buf[:l]))
	}
	return args, nil
}

func handle(c net.Conn) {
	defer c.Close()
	r := bufio.NewReader(c)
	for {
		args, err := readCommand(r)
		if err != nil {
			return
		}
		cmd := strings.ToUpper(args[0])
		switch {
		case cmd == "PING":
			fmt.Fprint(c, "+PONG\\r\\n")
		case cmd == "SET" && len(args) >= 3:
			store[args[1]] = args[2]
			fmt.Fprint(c, "+OK\\r\\n")
		case cmd == "GET" && len(args) >= 2:
			if v, ok := store[args[1]]; ok {
				fmt.Fprintf(c, "$%d\\r\\n%s\\r\\n", len(v), v)
			} else {
				fmt.Fprint(c, "$-1\\r\\n")
			}
		case cmd == "DEL" && len(args) >= 2:
			_, ok := store[args[1]]
			delete(store, args[1])
			if ok { fmt.Fprint(c, ":1\\r\\n") } else { fmt.Fprint(c, ":0\\r\\n") }
		default:
			fmt.Fprint(c, "-ERR unknown command\\r\\n")
		}
	}
}

func main() {
	ln, err := net.Listen("tcp", ":8080")
	if err != nil { panic(err) }
	for {
		c, err := ln.Accept()
		if err == nil { go handle(c) }
	}
}
`,
      };
    }

    if (language === 'javascript' || language === 'typescript') {
      const sourceName = language === 'typescript' ? 'server.ts' : 'server.js';
      return {
        Dockerfile: `FROM node:22-bookworm-slim
WORKDIR /app
COPY ${sourceName} /app/server.js
EXPOSE 8080
CMD ["node", "/app/server.js"]
`,
        [sourceName]: `const net = require('node:net');

const store = new Map();

function tryParse(buffer) {
  const text = buffer.toString('binary');
  if (!text.startsWith('*')) return null;
  let pos = text.indexOf('\\r\\n');
  if (pos < 0) return null;
  const n = Number(text.slice(1, pos));
  pos += 2;
  const args = [];
  for (let i = 0; i < n; i++) {
    if (text[pos] !== '$') return null;
    const end = text.indexOf('\\r\\n', pos);
    if (end < 0) return null;
    const len = Number(text.slice(pos + 1, end));
    pos = end + 2;
    if (buffer.length < pos + len + 2) return null;
    args.push(buffer.subarray(pos, pos + len));
    pos += len + 2;
  }
  return { args, used: pos };
}

function bulk(value) {
  if (value == null) return Buffer.from('$-1\\r\\n');
  return Buffer.concat([Buffer.from('$' + value.length + '\\r\\n'), value, Buffer.from('\\r\\n')]);
}

net.createServer((socket) => {
  let buffer = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const parsed = tryParse(buffer);
      if (!parsed) break;
      buffer = buffer.subarray(parsed.used);
      const args = parsed.args;
      const cmd = args[0].toString().toUpperCase();
      if (cmd === 'PING') {
        socket.write('+PONG\\r\\n');
      } else if (cmd === 'SET' && args.length >= 3) {
        store.set(args[1].toString('binary'), args[2]);
        socket.write('+OK\\r\\n');
      } else if (cmd === 'GET' && args.length >= 2) {
        socket.write(bulk(store.get(args[1].toString('binary'))));
      } else if (cmd === 'DEL' && args.length >= 2) {
        const key = args[1].toString('binary');
        const existed = store.delete(key);
        socket.write(existed ? ':1\\r\\n' : ':0\\r\\n');
      } else {
        socket.write('-ERR unknown command\\r\\n');
      }
    }
  });
}).listen(8080, '0.0.0.0');
`,
      };
    }

    if (language === 'java') {
      return {
        Dockerfile: `FROM eclipse-temurin:21-jdk AS build
WORKDIR /build
COPY Server.java /build/Server.java
RUN javac Server.java

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/Server.class /app/Server.class
EXPOSE 8080
CMD ["java", "Server"]
`,
        'Server.java': `import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;

public class Server {
    static final ConcurrentHashMap<String, byte[]> store = new ConcurrentHashMap<>();

    static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        int prev = -1;
        while (true) {
            int c = in.read();
            if (c < 0) throw new EOFException();
            if (prev == '\\r' && c == '\\n') break;
            if (prev >= 0) out.write(prev);
            prev = c;
        }
        return out.toString(StandardCharsets.UTF_8);
    }

    static byte[] readExact(InputStream in, int n) throws IOException {
        byte[] data = in.readNBytes(n);
        in.readNBytes(2);
        return data;
    }

    static List<byte[]> readCommand(InputStream in) throws IOException {
        String first = readLine(in);
        if (!first.startsWith("*")) throw new EOFException();
        int n = Integer.parseInt(first.substring(1));
        ArrayList<byte[]> args = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            String head = readLine(in);
            int len = Integer.parseInt(head.substring(1));
            args.add(readExact(in, len));
        }
        return args;
    }

    static void handle(Socket s) {
        try (s; InputStream in = s.getInputStream(); OutputStream out = s.getOutputStream()) {
            while (true) {
                List<byte[]> args = readCommand(in);
                String cmd = new String(args.get(0), StandardCharsets.UTF_8).toUpperCase(Locale.ROOT);
                if (cmd.equals("PING")) {
                    out.write("+PONG\\r\\n".getBytes());
                } else if (cmd.equals("SET") && args.size() >= 3) {
                    store.put(new String(args.get(1), StandardCharsets.ISO_8859_1), args.get(2));
                    out.write("+OK\\r\\n".getBytes());
                } else if (cmd.equals("GET") && args.size() >= 2) {
                    byte[] v = store.get(new String(args.get(1), StandardCharsets.ISO_8859_1));
                    if (v == null) out.write("$-1\\r\\n".getBytes());
                    else {
                        out.write(("$" + v.length + "\\r\\n").getBytes());
                        out.write(v);
                        out.write("\\r\\n".getBytes());
                    }
                } else if (cmd.equals("DEL") && args.size() >= 2) {
                    boolean existed = store.remove(new String(args.get(1), StandardCharsets.ISO_8859_1)) != null;
                    out.write((existed ? ":1\\r\\n" : ":0\\r\\n").getBytes());
                } else {
                    out.write("-ERR unknown command\\r\\n".getBytes());
                }
                out.flush();
            }
        } catch (IOException ignored) {}
    }

    public static void main(String[] args) throws Exception {
        ServerSocket server = new ServerSocket(8080);
        while (true) new Thread(() -> handle(accept(server))).start();
    }

    static Socket accept(ServerSocket server) {
        try { return server.accept(); } catch (IOException e) { throw new RuntimeException(e); }
    }
}
`,
      };
    }

    if (language === 'rust') {
      return {
        Dockerfile: `FROM rust:1-bookworm AS build
WORKDIR /build
COPY server.rs /build/server.rs
RUN rustc -O -o server server.rs

FROM debian:bookworm-slim
COPY --from=build /build/server /app/server
EXPOSE 8080
CMD ["/app/server"]
`,
        'server.rs': `use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;

fn read_command(reader: &mut BufReader<TcpStream>) -> std::io::Result<Vec<Vec<u8>>> {
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let n: usize = line.trim_end().trim_start_matches('*').parse().unwrap_or(0);
    let mut args = Vec::with_capacity(n);
    for _ in 0..n {
        line.clear();
        reader.read_line(&mut line)?;
        let len: usize = line.trim_end().trim_start_matches('$').parse().unwrap_or(0);
        let mut buf = vec![0u8; len + 2];
        reader.read_exact(&mut buf)?;
        args.push(buf[..len].to_vec());
    }
    Ok(args)
}

fn handle(stream: TcpStream, store: Arc<Mutex<HashMap<Vec<u8>, Vec<u8>>>>) {
    let mut reader = BufReader::new(stream.try_clone().unwrap());
    let mut writer = stream;
    while let Ok(args) = read_command(&mut reader) {
        if args.is_empty() { break; }
        let cmd = String::from_utf8_lossy(&args[0]).to_ascii_uppercase();
        match cmd.as_str() {
            "PING" => { let _ = writer.write_all(b"+PONG\\r\\n"); }
            "SET" if args.len() >= 3 => {
                store.lock().unwrap().insert(args[1].clone(), args[2].clone());
                let _ = writer.write_all(b"+OK\\r\\n");
            }
            "GET" if args.len() >= 2 => {
                let value = store.lock().unwrap().get(&args[1]).cloned();
                if let Some(v) = value {
                    let _ = writer.write_all(format!("$ {}\\r\\n", v.len()).replace("$ ", "$").as_bytes());
                    let _ = writer.write_all(&v);
                    let _ = writer.write_all(b"\\r\\n");
                } else {
                    let _ = writer.write_all(b"$-1\\r\\n");
                }
            }
            "DEL" if args.len() >= 2 => {
                let existed = store.lock().unwrap().remove(&args[1]).is_some();
                let _ = writer.write_all(if existed { b":1\\r\\n" } else { b":0\\r\\n" });
            }
            _ => { let _ = writer.write_all(b"-ERR unknown command\\r\\n"); }
        }
        let _ = writer.flush();
    }
}

fn main() {
    let listener = TcpListener::bind("0.0.0.0:8080").unwrap();
    let store = Arc::new(Mutex::new(HashMap::new()));
    for stream in listener.incoming().flatten() {
        let s = Arc::clone(&store);
        thread::spawn(move || handle(stream, s));
    }
}
`,
      };
    }

    if (language === 'c') {
      return {
        Dockerfile: `FROM gcc:13-bookworm AS build
WORKDIR /build
COPY server.c /build/server.c
RUN gcc -O2 -std=c11 -o server server.c

FROM debian:bookworm-slim
COPY --from=build /build/server /app/server
EXPOSE 8080
CMD ["/app/server"]
`,
        'server.c': `#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Entry { char key[128]; char value[256]; struct Entry* next; } Entry;
static Entry* store = NULL;

static int read_line(int fd, char* out, int cap) {
    int n = 0;
    char c = 0;
    while (n + 1 < cap && recv(fd, &c, 1, 0) == 1) {
        if (c == '\\r') { recv(fd, &c, 1, 0); out[n] = 0; return 1; }
        out[n++] = c;
    }
    return 0;
}

static int read_exact(int fd, char* out, int n) {
    int got = 0;
    while (got < n) {
        int r = recv(fd, out + got, n - got, 0);
        if (r <= 0) return 0;
        got += r;
    }
    char crlf[2];
    return recv(fd, crlf, 2, 0) == 2;
}

static Entry* find_key(const char* key) {
    for (Entry* e = store; e; e = e->next) if (strcmp(e->key, key) == 0) return e;
    return NULL;
}

static void set_key(const char* key, const char* value) {
    Entry* e = find_key(key);
    if (!e) { e = calloc(1, sizeof(Entry)); strncpy(e->key, key, sizeof(e->key)-1); e->next = store; store = e; }
    strncpy(e->value, value, sizeof(e->value)-1);
}

static int del_key(const char* key) {
    Entry **p = &store;
    while (*p) {
        if (strcmp((*p)->key, key) == 0) { Entry* old = *p; *p = old->next; free(old); return 1; }
        p = &(*p)->next;
    }
    return 0;
}

static void send_text(int fd, const char* s) { send(fd, s, strlen(s), 0); }

static void handle(int fd) {
    char line[256], args[3][256];
    while (read_line(fd, line, sizeof(line))) {
        if (line[0] != '*') break;
        int argc = atoi(line + 1);
        for (int i = 0; i < argc && i < 3; ++i) {
            if (!read_line(fd, line, sizeof(line))) return;
            int len = atoi(line + 1);
            if (!read_exact(fd, args[i], len)) return;
            args[i][len] = 0;
        }
        for (char* p = args[0]; *p; ++p) *p = (char)toupper(*p);
        if (strcmp(args[0], "PING") == 0) send_text(fd, "+PONG\\r\\n");
        else if (strcmp(args[0], "SET") == 0 && argc >= 3) { set_key(args[1], args[2]); send_text(fd, "+OK\\r\\n"); }
        else if (strcmp(args[0], "GET") == 0 && argc >= 2) {
            Entry* e = find_key(args[1]);
            if (!e) send_text(fd, "$-1\\r\\n");
            else { char head[64]; snprintf(head, sizeof(head), "$%zu\\r\\n", strlen(e->value)); send_text(fd, head); send_text(fd, e->value); send_text(fd, "\\r\\n"); }
        } else if (strcmp(args[0], "DEL") == 0 && argc >= 2) send_text(fd, del_key(args[1]) ? ":1\\r\\n" : ":0\\r\\n");
        else send_text(fd, "-ERR unknown command\\r\\n");
    }
}

int main(void) {
    int srv = socket(AF_INET, SOCK_STREAM, 0);
    int yes = 1; setsockopt(srv, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET; addr.sin_addr.s_addr = INADDR_ANY; addr.sin_port = htons(8080);
    bind(srv, (struct sockaddr*)&addr, sizeof(addr));
    listen(srv, 128);
    while (1) { int fd = accept(srv, NULL, NULL); if (fd >= 0) { handle(fd); close(fd); } }
}
`,
      };
    }

    if (language === 'pascal') {
      return {
        Dockerfile: `FROM debian:bookworm-slim
WORKDIR /app
COPY server.pas /app/server.pas
RUN apt-get update && apt-get install -y --no-install-recommends fp-compiler && fpc -O2 -oserver server.pas && rm -rf /var/lib/apt/lists/*
EXPOSE 8080
CMD ["/app/server"]
`,
        'server.pas': `program Server;
begin
  { TCP service skeleton. Implement RESP SET/GET/DEL/PING on port 8080 here. }
  while true do begin end;
end.
`,
      };
    }

    if (language === 'moonbit') {
      return {
        Dockerfile: `FROM debian:bookworm-slim
WORKDIR /app
COPY server.mbt /app/server.mbt
EXPOSE 8080
CMD ["sh", "-c", "echo 'MoonBit TCP service starter: provide a runtime-capable Dockerfile for port 8080' >&2; sleep 3600"]
`,
        'server.mbt': `fn main {
  println("Implement a RESP TCP server on port 8080 and update Dockerfile to build/run it.")
}
`,
      };
    }

    if (language === 'cangjie') {
      return {
        Dockerfile: `FROM debian:bookworm-slim
WORKDIR /app
COPY server.cj /app/server.cj
EXPOSE 8080
CMD ["sh", "-c", "echo 'Cangjie TCP service starter: provide an SDK image/Dockerfile for port 8080' >&2; sleep 3600"]
`,
        'server.cj': `main(): Int64 {
    // Implement a RESP TCP server on port 8080 and update Dockerfile to build/run it.
    return 0
}
`,
      };
    }

    return {
      Dockerfile: `${language === 'pypy' ? 'FROM pypy:3.10-slim' : 'FROM python:3.11-slim'}
WORKDIR /app
COPY server.py /app/server.py
EXPOSE 8080
CMD ["${language === 'pypy' ? 'pypy3' : 'python'}", "-u", "server.py"]
`,
      'server.py': `import asyncio

STORE: dict[bytes, bytes] = {}

async def read_command(reader: asyncio.StreamReader) -> list[bytes] | None:
    line = await reader.readuntil(b"\\r\\n")
    if not line.startswith(b"*"):
        return None
    n = int(line[1:-2])
    args: list[bytes] = []
    for _ in range(n):
        head = await reader.readuntil(b"\\r\\n")
        if not head.startswith(b"$"):
            return None
        length = int(head[1:-2])
        data = await reader.readexactly(length)
        await reader.readexactly(2)
        args.append(data)
    return args

async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while True:
            try:
                args = await read_command(reader)
            except (asyncio.IncompleteReadError, ConnectionResetError):
                return
            if not args:
                return
            cmd = args[0].upper()
            if cmd == b"PING":
                writer.write(b"+PONG\\r\\n")
            elif cmd == b"SET" and len(args) >= 3:
                STORE[args[1]] = args[2]
                writer.write(b"+OK\\r\\n")
            elif cmd == b"GET" and len(args) >= 2:
                value = STORE.get(args[1])
                if value is None:
                    writer.write(b"$-1\\r\\n")
                else:
                    writer.write(b"$" + str(len(value)).encode() + b"\\r\\n" + value + b"\\r\\n")
            elif cmd == b"DEL" and len(args) >= 2:
                existed = args[1] in STORE
                STORE.pop(args[1], None)
                writer.write(b":" + (b"1" if existed else b"0") + b"\\r\\n")
            else:
                writer.write(b"-ERR unknown command\\r\\n")
            await writer.drain()
    finally:
        writer.close()
        await writer.wait_closed()

async def main() -> None:
    server = await asyncio.start_server(handle, "0.0.0.0", 8080)
    async with server:
        await server.serve_forever()

if __name__ == "__main__":
    asyncio.run(main())
`,
    };
  }

  function formatToolArgs(name: string, args: Record<string, unknown>): string {
    if (name === 'list_files') return '';
    if (name === 'read_file' || name === 'write_file' || name === 'run_code' || name === 'run_python') {
      const p = String(args.path ?? '');
      return p ? ` ${p}` : '';
    }
    try {
      const s = JSON.stringify(args);
      return s.length > 60 ? ` ${s.slice(0, 57)}…` : ` ${s}`;
    } catch {
      return '';
    }
  }

  function indent(s: string, prefix: string): string {
    return s.split('\n').map((l) => `${prefix}${l}`).join('\n');
  }

  /**
   * Real submission flow. Single-file problems send `code`; service problems
   * send the editable workspace as `files` so Dockerfile + sources reach the
   * http/tcp judge intact.
   */
  const handleSubmit = async () => {
    if (!contestId || !contest) return;
    if (!isAuthenticated) {
      appendTerminal({
        input: '$ submit',
        output: '\n[error] Sign in first to submit.\n',
        timestamp: new Date(),
      });
      return;
    }
    const problem = currentProblem;
    if (!problem) {
      appendTerminal({
        input: '$ submit',
        output: '\n[error] This contest has no problems configured.\n',
        timestamp: new Date(),
      });
      return;
    }
    const serviceProblem =
      problem.problemType === 'http_service' ||
      problem.problemType === 'tcp_service';

    const liveTree = overlayEditorBuffer(fsRef.current);

    if (serviceProblem) {
      const bundle = flattenEditableFiles(liveTree);
      if (!bundle.Dockerfile) {
        appendTerminal({
          input: '$ submit',
          output: '\n[error] service submissions require a root Dockerfile.\n',
          timestamp: new Date(),
        });
        return;
      }

      if (enrollState.state !== 'ready') {
        try {
          const res = await enrollInContest(Number(contestId));
          setEnrollState({ state: 'ready', remaining: res.remaining_tokens });
          setWalletRemaining(res.remaining_tokens);
        } catch (err) {
          const msg = err instanceof ApiError ? `${err.status}: ${err.message}` : String(err);
          appendTerminal({
            input: '$ submit',
            output: `\n[error] cannot open contest wallet — ${msg}\n`,
            timestamp: new Date(),
          });
          return;
        }
      }

      appendTerminal({
        input: '$ submit files',
        output: `Submitting ${Object.keys(bundle).length} files to problem #${problem.id} (${problem.title})…\n`,
        timestamp: new Date(),
      });

      await submitAndPoll(
        { problem_id: Number(problem.id), language: selectedLanguage, files: bundle },
        { timeoutMs: 420_000 },
      );
      return;
    }

    // Locate the solution file (whatever `solution.*` we picked when the
    // tree was built). If the user is currently editing it, prefer the live
    // editor buffer because they may not have triggered a re-select yet.
    const solutionFile = (() => {
      const find = (nodes: FileNode[]): FileNode | null => {
        for (const n of nodes) {
          if (n.type === 'file' && n.name.startsWith('solution')) return n;
          if (n.children) {
            const f = find(n.children);
            if (f) return f;
          }
        }
        return null;
      };
      return find(liveTree);
    })();
    if (!solutionFile) {
      appendTerminal({
        input: '$ submit',
        output: '\n[error] no solution.* file found in workspace.\n',
        timestamp: new Date(),
      });
      return;
    }
    const code =
      selectedFile?.id === solutionFile.id ? editorContent : solutionFile.content ?? '';
    if (!code.trim()) {
      appendTerminal({
        input: '$ submit',
        output: '\n[error] solution file is empty.\n',
        timestamp: new Date(),
      });
      return;
    }

    // Make sure the contestant is enrolled (so the wallet exists and the
    // submissions endpoint won't reject them with 403).
    if (enrollState.state !== 'ready') {
      try {
        const res = await enrollInContest(Number(contestId));
        setEnrollState({ state: 'ready', remaining: res.remaining_tokens });
        setWalletRemaining(res.remaining_tokens);
      } catch (err) {
        const msg = err instanceof ApiError ? `${err.status}: ${err.message}` : String(err);
        appendTerminal({
          input: '$ submit',
          output: `\n[error] cannot open contest wallet — ${msg}\n`,
          timestamp: new Date(),
        });
        return;
      }
    }

    appendTerminal({
      input: `$ submit ${solutionFile.name}`,
      output: `Submitting to problem #${problem.id} (${problem.title})…\n`,
      timestamp: new Date(),
    });

    await submitAndPoll({ problem_id: Number(problem.id), language: selectedLanguage, code });
  };

  const submitAndPoll = async (
    payload: Parameters<typeof submitSolution>[0],
    opts: { timeoutMs?: number } = {},
  ) => {
    let created: Submission;
    try {
      created = await submitSolution(payload);
    } catch (err) {
      const msg = err instanceof ApiError ? `${err.status}: ${err.message}` : String(err);
      updateLastTerminal((cmd) => ({
        ...cmd,
        output: (cmd.output || '') + `[error] ${msg}\n`,
      }));
      return;
    }
    updateLastTerminal((cmd) => ({
      ...cmd,
      output: (cmd.output || '') +
        `submission #${created.id} created — status: ${created.status}\n`,
    }));

    let lastSeenCases = 0;
    try {
      const verdict = await pollSubmission(
        created.id,
        (s) => {
          updateLastTerminal((cmd) => ({
            ...cmd,
            output: (cmd.output || '') + formatProgress(s, lastSeenCases),
          }));
          lastSeenCases = s.metrics?.cases?.length ?? lastSeenCases;
        },
        { intervalMs: 800, timeoutMs: opts.timeoutMs ?? 120_000 },
      );
      updateLastTerminal((cmd) => ({
        ...cmd,
        output: (cmd.output || '') + formatVerdict(verdict),
      }));
    } catch (err) {
      const msg = (err as { message?: string })?.message ?? String(err);
      updateLastTerminal((cmd) => ({
        ...cmd,
        output: (cmd.output || '') + `[error] ${msg}\n`,
      }));
    }
  };

  /**
   * Pretty-print a single submission state delta. Returns the suffix that
   * should be appended to the terminal block (no leading "$ submit" line).
   * The caller is responsible for de-duplication: we only show new test
   * cases (`>= lastSeenCases`), which keeps the terminal from spamming the
   * same "Test 1 ✓" line on every poll.
   */
  function formatProgress(s: Submission, lastSeenCases: number): string {
    const lines: string[] = [];
    if (s.status === 'Pending' || s.status === 'Running') {
      // Stream new per-case results as they arrive.
      const cases = s.metrics?.cases ?? [];
      for (let i = lastSeenCases; i < cases.length; i++) {
        const c = cases[i];
        const sym = c.passed ? '✓' : '✗';
        const ms = typeof c.time_ms === 'number' ? ` (${c.time_ms} ms)` : '';
        lines.push(`  ${sym} test ${i + 1} ${c.status}${ms}`);
      }
      if (lines.length === 0 && s.status === 'Running' && lastSeenCases === 0) {
        lines.push('running…');
      }
    }
    return lines.length ? lines.join('\n') + '\n' : '';
  }

  function formatVerdict(s: Submission): string {
    // Per-case lines were already streamed by formatProgress(); only print
    // the summary block here so we don't repeat the test bullets.
    const lines: string[] = [''];
    const badge = s.status === 'AC' ? 'AC ✓' : s.status;
    lines.push(`Result: ${badge}`);
    const parts = [`Score: ${s.score}`];
    if (s.test_cases_total) parts.push(`passed ${s.test_cases_passed}/${s.test_cases_total}`);
    if (s.time_ms) parts.push(`${s.time_ms} ms`);
    lines.push(parts.join('  ·  '));
    if (s.error_message) lines.push(`Error: ${s.error_message}`);
    lines.push('');
    return lines.join('\n');
  }

  if (!contest) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Contest Not Found</h1>
          <Link to={`${pathPrefix}/contests`} className="btn-primary mt-4">Back to Contests</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-gray-950">
      {/* Top Bar */}
      <header className="h-12 bg-gray-900 border-b border-gray-800 flex items-center justify-between px-4">
        <div className="flex items-center gap-4">
          <Link to={`${pathPrefix}/contests/${contestId}`} className="text-gray-400 hover:text-white">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div className="flex items-center gap-2">
            <Code2 className="w-5 h-5 text-purple-500" />
            <span className="font-semibold text-white">{contest.title}</span>
          </div>
          <span className={`px-2 py-0.5 text-xs rounded ${
            contest.mode === 'vibe' ? 'bg-purple-900/50 text-purple-400' :
            contest.mode === 'hybrid' ? 'bg-orange-900/50 text-orange-400' :
            'bg-blue-900/50 text-blue-400'
          }`}>
            {contest.mode.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-gray-400">
            <Clock className="w-4 h-4" />
            <span className="text-sm">2:45:30</span>
          </div>

          {/* Resource Usage Indicator */}
          {contest.resourceLimits && contest.resourceLimits.development.devTokenPool > 0 && (
            <div className="flex items-center gap-3 px-3 py-1 bg-gray-800/50 rounded-lg border border-gray-700">
              <div className="flex items-center gap-1.5" title={t('resources.devTokenPool')}>
                <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                <span className="text-xs text-purple-300">
                  {(contest.resourceLimits.development.devTokenPool / 1000).toFixed(0)}K
                </span>
                <span className="text-xs text-gray-500">tokens</span>
              </div>
              {contest.resourceLimits.development.gpuHours > 0 && (
                <>
                  <div className="w-px h-4 bg-gray-700" />
                  <div className="flex items-center gap-1.5" title={t('resources.gpuHours')}>
                    <span className="text-xs text-cyan-400">GPU</span>
                    <span className="text-xs text-cyan-300">
                      {contest.resourceLimits.development.gpuHours}h
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
          
          <select
            value={selectedLanguage}
            onChange={(e) => {
              const nextLanguage = e.target.value;
              const liveTree = commitEditorBuffer();
              persistWorkspaceSnapshot(liveTree);
              if (languagePreferenceKey) {
                try { localStorage.setItem(languagePreferenceKey, nextLanguage); } catch { /* ignore */ }
              }
              setSelectedLanguage(nextLanguage);
            }}
            className="bg-gray-800 border border-gray-700 rounded px-3 py-1 text-sm text-gray-200"
            disabled={contest?.category === 'data-science'}
          >
            {availableLanguages.map(lang => (
              <option key={lang.id} value={lang.id}>
                {lang.icon} {lang.name}
              </option>
            ))}
          </select>

          {isVibeMode && <ModelSelector />}

          {walletRemaining !== null && (
            <div
              className="flex items-center gap-1.5 px-2 py-1 bg-gray-800/60 border border-gray-700 rounded text-xs"
              title="AI tokens remaining in this contest's wallet"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span className="text-purple-300 font-mono">{walletRemaining.toLocaleString()}</span>
            </div>
          )}

          <button onClick={handleSubmit} className="btn-primary px-4 py-1 text-sm flex items-center gap-2">
            <Play className="w-4 h-4" />
            {t('common.submit')}
          </button>

          <Link to={`${pathPrefix}/leaderboard/${contestId}`} className="text-gray-400 hover:text-white">
            <Trophy className="w-5 h-5" />
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        {/* File Explorer */}
        <aside className="w-56 bg-gray-900 border-r border-gray-800 flex flex-col">
          <div className="p-3 border-b border-gray-800 flex items-center justify-between">
            <span className="text-xs font-medium text-gray-400 uppercase">Explorer</span>
            <div className="flex items-center gap-1">
              <button onClick={handleCreateFile} className="text-gray-500 hover:text-gray-300" title="New file">
                <FilePlus2 className="w-4 h-4" />
              </button>
              <button onClick={handleCreateFolder} className="text-gray-500 hover:text-gray-300" title="New folder">
                <FolderPlus className="w-4 h-4" />
              </button>
              <button onClick={handleRenameNode} className="text-gray-500 hover:text-gray-300 disabled:opacity-30" title="Rename" disabled={!selectedNodeId}>
                <Pencil className="w-4 h-4" />
              </button>
              <button onClick={handleCopyNode} className="text-gray-500 hover:text-gray-300 disabled:opacity-30" title="Copy file/folder" disabled={!selectedNodeId}>
                <Copy className="w-4 h-4" />
              </button>
              <button onClick={handlePasteNode} className="text-gray-500 hover:text-gray-300 disabled:opacity-30" title="Paste file/folder" disabled={!fileClipboard}>
                <ClipboardPaste className="w-4 h-4" />
              </button>
              <button onClick={handleLoadStarter} className="text-gray-500 hover:text-gray-300" title="Load starter">
                <RefreshCcw className="w-4 h-4" />
              </button>
              <button onClick={handleDeleteNode} className="text-gray-500 hover:text-red-300 disabled:opacity-30" title="Delete" disabled={!selectedNodeId}>
                <Trash2 className="w-4 h-4" />
              </button>
              <Settings className="w-4 h-4 text-gray-600" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto py-2">
            {files.map(node => (
              <FileTreeItem
                key={node.id}
                node={node}
                depth={0}
                selectedNode={selectedNodeId}
                onSelect={handleFileSelect}
                onToggle={handleFolderToggle}
              />
            ))}
          </div>
        </aside>

        {/* Editor and Problem Panel */}
        <div className="flex-1 flex flex-col">
          <div className="flex-1 flex overflow-hidden">
            {/* Problem Panel */}
            {showProblem && currentProblem && (
              <div className="w-96 bg-gray-900 border-r border-gray-800 flex flex-col">
                <div className="p-3 border-b border-gray-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-white">{t('problem.problem')}</span>
                    <Link 
                      to={`${pathPrefix}/contests/${contestId}/problem/${currentProblemIndex}`}
                      className="text-xs text-purple-400 hover:text-purple-300"
                    >
                      {t('ide.viewFullProblem')}
                    </Link>
                  </div>
                  <button onClick={() => setShowProblem(false)} className="text-gray-500 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4">
                  <h2 className="text-lg font-bold text-white mb-3">
                    {currentProblem.title}
                  </h2>
                  <MarkdownView source={currentProblem.description} />
                  {currentProblem.inputFormat && (
                    <>
                      <h4 className="text-white mt-4">Input Format</h4>
                      <p className="text-gray-400 text-sm whitespace-pre-wrap">
                        {currentProblem.inputFormat}
                      </p>
                    </>
                  )}
                  {currentProblem.outputFormat && (
                    <>
                      <h4 className="text-white mt-4">Output Format</h4>
                      <p className="text-gray-400 text-sm">
                        {currentProblem.outputFormat}
                      </p>
                    </>
                  )}
                  <div className="prose prose-invert prose-sm max-w-none">
                    <h4 className="text-white mt-4">Constraints</h4>
                    <ul className="text-gray-400 text-sm">
                      {currentProblem.constraints.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                    
                    <h4 className="text-white mt-4">Example</h4>
                    {currentProblem.examples.map((ex, i) => (
                      <div key={i} className="bg-gray-800 rounded p-3 text-sm">
                        <p className="text-gray-400 mb-1">Input:</p>
                        <pre className="text-green-400 mb-2">{ex.input}</pre>
                        <p className="text-gray-400 mb-1">Output:</p>
                        <pre className="text-blue-400">{ex.output}</pre>
                        {ex.explanation && (
                          <p className="text-gray-500 mt-2 text-xs">{ex.explanation}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Code Editor */}
            <div className="flex-1 flex flex-col bg-gray-950">
              {/* Tabs */}
              <div className="h-10 bg-gray-900 border-b border-gray-800 flex items-center px-2">
                {selectedFile && (
                  <div className="flex items-center gap-2 px-3 py-1 bg-gray-800 rounded text-sm">
                    <FileCode className="w-4 h-4 text-purple-400" />
                    <span className="text-gray-200">{selectedFile.name}</span>
                  </div>
                )}
                {!showProblem && contest.problems.length > 0 && (
                  <button
                    onClick={() => setShowProblem(true)}
                    className="ml-2 text-gray-500 hover:text-white text-sm"
                  >
                    Show Problem
                  </button>
                )}
              </div>

              {/* Editor Area */}
              <div className="flex-1 overflow-hidden relative">
                {isPureVibeMode && selectedFile?.name !== 'PROBLEM.md' && (
                  <div className="absolute top-2 right-2 z-10 flex items-center gap-2 px-3 py-1.5 bg-purple-900/80 rounded-lg border border-purple-500/50">
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    <span className="text-xs text-purple-300">{t('ide.vibeMode.readOnlyHint')}</span>
                  </div>
                )}
                {selectedFile?.name === 'PROBLEM.md' ? (
                  // Render the auto-generated problem statement as styled
                  // markdown so the contestant gets a real reading view, not
                  // a wall of raw `#` and ``` markers.
                  <div className="w-full h-full overflow-y-auto bg-gray-950 p-6">
                    <MarkdownView source={editorContent} />
                  </div>
                ) : (
                  <textarea
                    value={editorContent}
                    onChange={(e) => !isPureVibeMode && handleEditorChange(e.target.value)}
                    readOnly={isPureVibeMode}
                    onPaste={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (isPureVibeMode || !sandboxClipboard) return;
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      handleEditorChange(editorContent.slice(0, start) + sandboxClipboard + editorContent.slice(end));
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + sandboxClipboard.length;
                      });
                    }}
                    onCopy={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const el = e.currentTarget;
                      setSandboxClipboard(editorContent.slice(el.selectionStart, el.selectionEnd));
                    }}
                    onCut={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (isPureVibeMode) return;
                      const el = e.currentTarget;
                      const text = editorContent.slice(el.selectionStart, el.selectionEnd);
                      setSandboxClipboard(text);
                      handleEditorChange(editorContent.slice(0, el.selectionStart) + editorContent.slice(el.selectionEnd));
                    }}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && ['c', 'v', 'x'].includes(e.key.toLowerCase())) {
                        return;
                      }
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    onDrop={(e) => e.preventDefault()}
                    onDragOver={(e) => e.preventDefault()}
                    className={`w-full h-full bg-gray-950 text-gray-100 p-4 font-mono text-sm resize-none focus:outline-none code-editor ${
                      isPureVibeMode ? 'cursor-not-allowed select-none' : ''
                    }`}
                    spellCheck={false}
                    placeholder="// Start coding here..."
                  />
                )}
              </div>
            </div>
          </div>

          {/* Terminal */}
          <div className={`bg-gray-900 border-t border-gray-800 flex flex-col transition-all ${
            terminalExpanded ? 'h-96' : 'h-48'
          } ${codeMode ? 'border-t-2 border-t-purple-500' : ''}`}>
            <div className="h-8 flex items-center justify-between px-3 border-b border-gray-800">
              <div className="flex items-center gap-2">
                {codeMode ? (
                  <>
                    <Sparkles className="w-4 h-4 text-purple-400" />
                    <span className="text-sm text-purple-400 font-medium">VibeArena Code</span>
                    <span className="text-xs text-gray-500 ml-2">({t('ide.codeCommand.prompt')})</span>
                    {isAiTyping && (
                      <span className="text-xs text-cyan-300 ml-2 font-mono">
                        tokens {agentTokenUsage.total.toLocaleString()}
                        {' '}
                        ({agentTokenUsage.prompt.toLocaleString()}p/
                        {agentTokenUsage.completion.toLocaleString()}c)
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <TerminalIcon className="w-4 h-4 text-gray-400" />
                    <span className="text-sm text-gray-400">{t('ide.terminal')}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2">
                {codeMode && (
                  <>
                    {isAiTyping && (
                      <button
                        onClick={stopActiveAgent}
                        className="text-xs text-red-300 hover:text-red-200"
                        title="Pause agent (Esc or Ctrl+C)"
                      >
                        stop
                      </button>
                    )}
                    <button
                      onClick={() => setTerminalOutput([])}
                      className="text-xs text-gray-500 hover:text-yellow-300"
                      title="Clear terminal"
                    >
                      reset
                    </button>
                    <button
                      onClick={() => setCodeMode(false)}
                      className="text-xs text-gray-500 hover:text-red-400"
                    >
                      exit
                    </button>
                  </>
                )}
                <button
                  onClick={() => setTerminalExpanded(!terminalExpanded)}
                  className="text-gray-500 hover:text-white"
                >
                  {terminalExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div ref={terminalRef} className="flex-1 overflow-y-auto p-3 font-mono text-sm terminal">
              <div className="text-green-400 mb-2">
                {t('ide.terminalWelcome')}
              </div>
              {isVibeMode && enrollState.state === 'unauthenticated' && (
                <div className="mb-2 text-yellow-400">
                  ⚠ Sign in to use the AI agent in this contest.
                </div>
              )}
              {isVibeMode && enrollState.state === 'pending' && (
                <div className="mb-2 text-gray-500">
                  Opening contest wallet…
                </div>
              )}
              {isVibeMode && enrollState.state === 'ready' && (
                <div className="mb-2 text-emerald-400">
                  ✓ Wallet ready · {enrollState.remaining.toLocaleString()} tokens · type{' '}
                  <span className="text-cyan-400">code</span> to launch the agent.
                </div>
              )}
              {isVibeMode && enrollState.state === 'error' && (
                <div className="mb-2 text-red-400">
                  ✗ Could not open wallet: {enrollState.message}
                </div>
              )}
              {terminalOutput.map((cmd, i) => (
                <div key={i} className="mb-2">
                  <div className={codeMode && cmd.input.startsWith('>') ? 'text-cyan-400' : 'text-purple-400'}>
                    {cmd.input.startsWith('>') ? cmd.input : `$ ${cmd.input}`}
                  </div>
                  <div className="text-gray-300 terminal-output whitespace-pre-wrap">
                    {(cmd.output || '').split('\n').map((line, idx) => {
                      const m = line.match(/^\x01tool\x01(.*)\x01$/);
                      if (m) {
                        return (
                          <div key={idx} className="text-fuchsia-400">
                            ✦ {m[1]}
                          </div>
                        );
                      }
                      return <div key={idx}>{line || '\u00a0'}</div>;
                    })}
                  </div>
                </div>
              ))}
              {isAiTyping && codeMode && (
                <div className="flex items-center gap-2 text-purple-400">
                  <div className="flex gap-1">
                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                    <span className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                  </div>
                  <span>{t('ide.aiChat.thinking')}</span>
                  <span className="text-xs text-cyan-300 font-mono">
                    {agentTokenUsage.total.toLocaleString()} tokens
                  </span>
                  <span className="text-xs text-gray-500">Esc/Ctrl+C to pause</span>
                </div>
              )}
            </div>
            <form onSubmit={handleTerminalSubmit} className="flex items-center px-3 py-2 border-t border-gray-800">
              {codeMode ? (
                <Sparkles className="w-4 h-4 text-purple-400 mr-2" />
              ) : (
                <span className="text-purple-400 mr-2">$</span>
              )}
              <input
                type="text"
                value={terminalInput}
                onChange={(e) => setTerminalInput(e.target.value)}
                disabled={isAiTyping}
                className="flex-1 bg-transparent text-gray-100 font-mono text-sm focus:outline-none disabled:opacity-50"
                placeholder={codeMode ? t('ide.codeCommand.prompt') : "Enter command..."}
              />
            </form>
          </div>
        </div>

        {/* AI Assistant Panel */}
        {isVibeMode && (
          <aside className={`bg-gray-900 border-l border-gray-800 flex flex-col transition-all ${
            showAI ? 'w-80' : 'w-12'
          }`}>
            {showAI ? (
              <>
                <div className="p-3 border-b border-gray-800 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-purple-400" />
                    <span className="font-medium text-white">VibeArena Code</span>
                    {isAiTyping && !codeMode && (
                      <span className="text-xs text-cyan-300 font-mono">
                        {agentTokenUsage.total.toLocaleString()} tokens
                      </span>
                    )}
                  </div>
                  <button onClick={() => setShowAI(false)} className="text-gray-500 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                
                <div ref={aiChatRef} className="flex-1 overflow-y-auto p-3 space-y-4">
                  {aiMessages.length === 0 && (
                    <div className="text-center py-8">
                      <Sparkles className="w-12 h-12 text-purple-500 mx-auto mb-3" />
                      <p className="text-gray-400 text-sm">
                        Hi! I'm VibeArena Code, your AI assistant. Ask me anything about the problem!
                      </p>
                    </div>
                  )}
                  {aiMessages.map(msg => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`max-w-[85%] rounded-lg px-3 py-2 ${
                        msg.role === 'user'
                          ? 'bg-purple-600 text-white'
                          : 'bg-gray-800 text-gray-200'
                      }`}>
                        {msg.role === 'assistant' && msg.reasoning && (
                          <details className="mb-1.5 group">
                            <summary className="text-[11px] text-gray-500 hover:text-gray-300 cursor-pointer flex items-center gap-1 list-none select-none">
                              <span className="opacity-60 group-open:rotate-90 inline-block transition-transform">▶</span>
                              <span>thinking ({msg.reasoning.length} chars)</span>
                            </summary>
                            <div className="mt-1.5 pl-2 border-l-2 border-purple-500/40 text-[11px] text-gray-500 whitespace-pre-wrap leading-relaxed">
                              {msg.reasoning}
                            </div>
                          </details>
                        )}
                        <p className="text-sm whitespace-pre-wrap">{msg.content || (msg.role === 'assistant' && msg.reasoning ? '…' : '')}</p>
                      </div>
                    </div>
                  ))}
                  {isAiTyping && (
                    <div className="flex justify-start">
                      <div className="bg-gray-800 rounded-lg px-3 py-2">
                        <div className="flex gap-1">
                          <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                          <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                          <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <form onSubmit={handleAISubmit} className="p-3 border-t border-gray-800">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      placeholder={t('ide.aiChat.placeholder')}
                      className="flex-1 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-purple-500"
                    />
                    <button
                      type="submit"
                      disabled={isAiTyping}
                      className="p-2 bg-purple-600 rounded-lg hover:bg-purple-500 transition-colors disabled:opacity-50"
                    >
                      <Send className="w-4 h-4 text-white" />
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <button
                onClick={() => setShowAI(true)}
                className="h-full flex items-center justify-center hover:bg-gray-800 transition-colors"
              >
                <Sparkles className="w-5 h-5 text-purple-400" />
              </button>
            )}
          </aside>
        )}
      </div>
      
      {/* Mock Mode Switcher */}
      <MockModeSwitcher />
    </div>
  );
}

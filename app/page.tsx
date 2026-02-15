'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import {
  FiCheckCircle, FiCircle, FiClock, FiSend, FiChevronDown, FiChevronUp,
  FiFilter, FiCalendar, FiTag, FiList, FiAlertCircle, FiArrowRight,
  FiLoader, FiMessageSquare, FiBarChart2, FiTarget, FiTrendingUp,
  FiRefreshCw, FiStar, FiZap, FiActivity, FiEdit3
} from 'react-icons/fi'

// ─── Constants ───────────────────────────────────────────────────────────────

const AGENT_ID = '6992402f485a0fead6bae4c5'
const AGENT_NAME = 'Task Organizer Agent'

// ─── Types ───────────────────────────────────────────────────────────────────

interface Task {
  id: string
  title: string
  dueDate: string
  priority: string
  category: string
  status: string
}

interface TaskSummary {
  totalTasks: number
  completed: number
  pending: number
  inProgress: number
}

interface AgentResponseData {
  action: string
  message: string
  tasks: Task[]
  summary: TaskSummary | null
}

interface ChatMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  tasks: Task[]
  summary: TaskSummary | null
  action: string
  timestamp: number
}

// ─── Sample Data ─────────────────────────────────────────────────────────────

const SAMPLE_TASKS: Task[] = [
  { id: 's1', title: 'Review quarterly budget report', dueDate: '2026-02-17', priority: 'urgent', category: 'Finance', status: 'todo' },
  { id: 's2', title: 'Prepare team standup slides', dueDate: '2026-02-16', priority: 'high', category: 'Management', status: 'in_progress' },
  { id: 's3', title: 'Update project documentation', dueDate: '2026-02-18', priority: 'medium', category: 'Documentation', status: 'todo' },
  { id: 's4', title: 'Deploy staging environment', dueDate: '2026-02-15', priority: 'high', category: 'Engineering', status: 'in_progress' },
  { id: 's5', title: 'Send client follow-up email', dueDate: '2026-02-19', priority: 'low', category: 'Communication', status: 'done' },
]

const SAMPLE_MESSAGES: ChatMessage[] = [
  { id: 'sm1', role: 'user', content: 'Add a task to review the quarterly budget report by Feb 17, it\'s urgent and related to finance.', tasks: [], summary: null, action: '', timestamp: 1 },
  { id: 'sm2', role: 'agent', content: 'I\'ve added your task "Review quarterly budget report" with urgent priority, due February 17th under the Finance category.', tasks: [{ id: 's1', title: 'Review quarterly budget report', dueDate: '2026-02-17', priority: 'urgent', category: 'Finance', status: 'todo' }], summary: null, action: 'add_tasks', timestamp: 2 },
  { id: 'sm3', role: 'user', content: 'What tasks do I have?', tasks: [], summary: null, action: '', timestamp: 3 },
  { id: 'sm4', role: 'agent', content: 'Here is a summary of your current tasks. You have 5 tasks total across different priorities and categories.', tasks: SAMPLE_TASKS, summary: { totalTasks: 5, completed: 1, pending: 3, inProgress: 2 }, action: 'list_tasks', timestamp: 4 },
]

// ─── Helpers ─────────────────────────────────────────────────────────────────

function safeParseResult(result: unknown): AgentResponseData {
  const r = result as Record<string, unknown> | null | undefined
  const respObj = r?.response as Record<string, unknown> | undefined
  const raw = respObj?.result as Record<string, unknown> | string | null | undefined

  if (!raw) {
    const msg = respObj?.message
    return { action: 'general_chat', message: (typeof msg === 'string' ? msg : '') || 'No response received.', tasks: [], summary: null }
  }

  if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>
    if (obj.action) {
      return {
        action: String(obj.action || 'general_chat'),
        message: String(obj.message || ''),
        tasks: Array.isArray(obj.tasks) ? (obj.tasks as Task[]) : [],
        summary: (obj.summary && typeof obj.summary === 'object') ? obj.summary as TaskSummary : null,
      }
    }
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      return {
        action: String(parsed.action || 'general_chat'),
        message: String(parsed.message || raw),
        tasks: Array.isArray(parsed.tasks) ? (parsed.tasks as Task[]) : [],
        summary: (parsed.summary && typeof parsed.summary === 'object') ? parsed.summary as TaskSummary : null,
      }
    } catch {
      return { action: 'general_chat', message: raw, tasks: [], summary: null }
    }
  }

  const rawObj = raw as Record<string, unknown>
  const msg = rawObj?.message || rawObj?.text || respObj?.message || ''
  return { action: 'general_chat', message: String(msg), tasks: [], summary: null }
}

function formatInline(text: string): React.ReactNode {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

function getPriorityStyle(priority: string): { bg: string; text: string; label: string } {
  const p = (priority || '').toLowerCase()
  if (p === 'urgent') return { bg: 'bg-red-100', text: 'text-red-700', label: 'Urgent' }
  if (p === 'high') return { bg: 'bg-orange-100', text: 'text-orange-700', label: 'High' }
  if (p === 'medium') return { bg: 'bg-amber-100', text: 'text-amber-700', label: 'Medium' }
  return { bg: 'bg-emerald-100', text: 'text-emerald-700', label: 'Low' }
}

function getStatusIcon(status: string) {
  const s = (status || '').toLowerCase()
  if (s === 'done') return <FiCheckCircle className="text-emerald-600 flex-shrink-0" size={16} />
  if (s === 'in_progress') return <FiClock className="text-blue-500 flex-shrink-0" size={16} />
  return <FiCircle className="text-muted-foreground flex-shrink-0" size={16} />
}

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const parts = dateStr.split('-')
    if (parts.length === 3) {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const monthIdx = parseInt(parts[1], 10) - 1
      const day = parseInt(parts[2], 10)
      if (monthIdx >= 0 && monthIdx < 12 && day > 0) {
        return `${months[monthIdx]} ${day}`
      }
    }
    return dateStr
  } catch {
    return dateStr
  }
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function PriorityBadge({ priority }: { priority: string }) {
  const style = getPriorityStyle(priority)
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.bg} ${style.text}`}>
      {style.label}
    </span>
  )
}

function TaskCard({ task, compact }: { task: Task; compact?: boolean }) {
  const isDone = (task?.status || '').toLowerCase() === 'done'
  return (
    <div className={`flex items-start gap-3 rounded-xl backdrop-blur-[16px] bg-white/75 border border-white/[0.18] shadow-sm transition-all duration-200 hover:shadow-md ${compact ? 'p-2.5' : 'p-3'}`}>
      {getStatusIcon(task?.status || '')}
      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium leading-tight ${isDone ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
          {task?.title || 'Untitled Task'}
        </p>
        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          <PriorityBadge priority={task?.priority || 'low'} />
          {task?.dueDate && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <FiCalendar size={11} />
              {formatDate(task.dueDate)}
            </span>
          )}
          {task?.category && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <FiTag size={11} />
              {task.category}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-3">
      <div className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '0ms' }} />
      <div className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '150ms' }} />
      <div className="w-2 h-2 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: '300ms' }} />
    </div>
  )
}

function CollapsibleSection({ title, icon, count, children, defaultOpen }: {
  title: string
  icon: React.ReactNode
  count: number
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen ?? true)
  return (
    <div className="mb-3">
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center justify-between w-full px-3 py-2 rounded-lg hover:bg-secondary/50 transition-colors duration-200 text-left"
      >
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-sm font-semibold text-foreground">{title}</span>
          <span className="text-xs font-medium text-muted-foreground bg-muted rounded-full px-2 py-0.5">{count}</span>
        </div>
        {open ? <FiChevronUp size={16} className="text-muted-foreground" /> : <FiChevronDown size={16} className="text-muted-foreground" />}
      </button>
      {open && <div className="mt-1.5 space-y-2 pl-1">{children}</div>}
    </div>
  )
}

function SummaryCard({ summary }: { summary: TaskSummary }) {
  return (
    <div className="grid grid-cols-2 gap-2 p-3 rounded-xl backdrop-blur-[16px] bg-white/75 border border-white/[0.18] shadow-sm">
      <div className="flex items-center gap-2 p-2 rounded-lg bg-primary/10">
        <FiList size={14} className="text-primary" />
        <div>
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="text-lg font-bold text-foreground">{summary?.totalTasks ?? 0}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 p-2 rounded-lg bg-emerald-500/10">
        <FiCheckCircle size={14} className="text-emerald-600" />
        <div>
          <p className="text-xs text-muted-foreground">Done</p>
          <p className="text-lg font-bold text-foreground">{summary?.completed ?? 0}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-500/10">
        <FiCircle size={14} className="text-amber-600" />
        <div>
          <p className="text-xs text-muted-foreground">Pending</p>
          <p className="text-lg font-bold text-foreground">{summary?.pending ?? 0}</p>
        </div>
      </div>
      <div className="flex items-center gap-2 p-2 rounded-lg bg-blue-500/10">
        <FiClock size={14} className="text-blue-500" />
        <div>
          <p className="text-xs text-muted-foreground">In Progress</p>
          <p className="text-lg font-bold text-foreground">{summary?.inProgress ?? 0}</p>
        </div>
      </div>
    </div>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [priorityFilter, setPriorityFilter] = useState<string>('all')
  const [showSampleData, setShowSampleData] = useState(false)
  const [sessionId, setSessionId] = useState('')
  const [userId, setUserId] = useState('')

  const chatEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Initialize session IDs on mount
  useEffect(() => {
    setSessionId(crypto.randomUUID())
    setUserId(crypto.randomUUID())
  }, [])

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  // Auto-focus input
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // Derive display data
  const displayTasks = showSampleData && tasks.length === 0 ? SAMPLE_TASKS : tasks
  const displayMessages = showSampleData && messages.length === 0 ? SAMPLE_MESSAGES : messages

  const filteredTasks = useMemo(() => {
    if (priorityFilter === 'all') return displayTasks
    return displayTasks.filter(t => (t?.priority || '').toLowerCase() === priorityFilter)
  }, [displayTasks, priorityFilter])

  const todoTasks = useMemo(() => filteredTasks.filter(t => (t?.status || '').toLowerCase() === 'todo'), [filteredTasks])
  const inProgressTasks = useMemo(() => filteredTasks.filter(t => (t?.status || '').toLowerCase() === 'in_progress'), [filteredTasks])
  const doneTasks = useMemo(() => filteredTasks.filter(t => (t?.status || '').toLowerCase() === 'done'), [filteredTasks])

  const totalCount = displayTasks.length
  const doneCount = displayTasks.filter(t => (t?.status || '').toLowerCase() === 'done').length
  const progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0

  // Send message handler
  const handleSend = useCallback(async (text?: string) => {
    const msg = (text || input).trim()
    if (!msg || loading) return

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: msg,
      tasks: [],
      summary: null,
      action: '',
      timestamp: Date.now(),
    }

    setMessages(prev => [...prev, userMessage])
    setInput('')
    setLoading(true)
    setActiveAgentId(AGENT_ID)

    try {
      const result = await callAIAgent(msg, AGENT_ID, { session_id: sessionId, user_id: userId })
      const resultObj = result as Record<string, unknown>

      if (resultObj?.success) {
        const data = safeParseResult(result)

        // Update local tasks based on action
        if (data.action === 'add_tasks' && Array.isArray(data.tasks) && data.tasks.length > 0) {
          setTasks(prev => {
            const existingIds = new Set(prev.map(t => t.id))
            const newTasks = data.tasks.filter(t => t?.id && !existingIds.has(t.id))
            return [...prev, ...newTasks]
          })
        } else if (data.action === 'update_task' && Array.isArray(data.tasks) && data.tasks.length > 0) {
          setTasks(prev => {
            const updated = [...prev]
            for (const incoming of data.tasks) {
              if (!incoming?.id) continue
              const idx = updated.findIndex(t => t.id === incoming.id)
              if (idx >= 0) {
                updated[idx] = { ...updated[idx], ...incoming }
              } else {
                updated.push(incoming)
              }
            }
            return updated
          })
        } else if (data.action === 'delete_task' && Array.isArray(data.tasks) && data.tasks.length > 0) {
          const deleteIds = new Set(data.tasks.map(t => t?.id).filter(Boolean))
          setTasks(prev => prev.filter(t => !deleteIds.has(t.id)))
        } else if ((data.action === 'list_tasks' || data.action === 'recommend') && Array.isArray(data.tasks) && data.tasks.length > 0) {
          setTasks(data.tasks)
        }

        const agentMessage: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'agent',
          content: data.message,
          tasks: Array.isArray(data.tasks) ? data.tasks : [],
          summary: data.summary,
          action: data.action,
          timestamp: Date.now(),
        }
        setMessages(prev => [...prev, agentMessage])
      } else {
        const errorMsg: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'agent',
          content: 'Sorry, I could not process your request. Please try again.',
          tasks: [],
          summary: null,
          action: 'general_chat',
          timestamp: Date.now(),
        }
        setMessages(prev => [...prev, errorMsg])
      }
    } catch {
      const errorMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'agent',
        content: 'An error occurred while communicating with the assistant. Please try again.',
        tasks: [],
        summary: null,
        action: 'general_chat',
        timestamp: Date.now(),
      }
      setMessages(prev => [...prev, errorMsg])
    } finally {
      setLoading(false)
      setActiveAgentId(null)
    }
  }, [input, loading, sessionId, userId])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }, [handleSend])

  const PRIORITY_FILTERS = ['all', 'urgent', 'high', 'medium', 'low']

  const SUGGESTIONS = [
    { label: "What's next?", icon: <FiArrowRight size={13} /> },
    { label: 'Show high priority', icon: <FiAlertCircle size={13} /> },
    { label: 'Weekly summary', icon: <FiBarChart2 size={13} /> },
    { label: 'Show all tasks', icon: <FiList size={13} /> },
  ]

  return (
    <div
      className="h-screen w-full flex overflow-hidden font-sans"
      style={{
        background: 'linear-gradient(135deg, hsl(120 25% 96%) 0%, hsl(140 30% 94%) 35%, hsl(160 25% 95%) 70%, hsl(100 20% 96%) 100%)',
        letterSpacing: '-0.01em',
        lineHeight: '1.55',
      }}
    >
      {/* ──── Left Sidebar ──── */}
      <aside className="w-[35%] min-w-[320px] max-w-[480px] h-full flex flex-col border-r border-border/60 bg-white/40 backdrop-blur-[16px]">
        {/* App Header */}
        <div className="px-5 pt-5 pb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center shadow-md shadow-primary/25">
              <FiTarget size={18} className="text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground tracking-tight">TaskFlow</h1>
              <p className="text-xs text-muted-foreground">Organize. Prioritize. Achieve.</p>
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <span className="text-xs text-muted-foreground">Sample</span>
            <button
              role="switch"
              aria-checked={showSampleData}
              onClick={() => setShowSampleData(!showSampleData)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${showSampleData ? 'bg-primary' : 'bg-muted'}`}
            >
              <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${showSampleData ? 'translate-x-[18px]' : 'translate-x-[3px]'}`} />
            </button>
          </label>
        </div>

        {/* Daily Progress */}
        <div className="px-5 pb-4">
          <div className="p-4 rounded-xl backdrop-blur-[16px] bg-white/75 border border-white/[0.18] shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <FiTrendingUp size={13} className="text-primary" />
                Daily Progress
              </span>
              <span className="text-xs font-bold text-foreground">{doneCount}/{totalCount}</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-500 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              {totalCount === 0 ? 'Add tasks to track progress' : progressPercent === 100 ? 'All tasks completed!' : `${progressPercent}% complete`}
            </p>
          </div>
        </div>

        {/* Quick Filters */}
        <div className="px-5 pb-3">
          <div className="flex items-center gap-1.5 mb-2">
            <FiFilter size={13} className="text-muted-foreground" />
            <span className="text-xs font-medium text-muted-foreground">Priority Filter</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {PRIORITY_FILTERS.map(f => (
              <button
                key={f}
                onClick={() => setPriorityFilter(f)}
                className={`px-3 py-1 rounded-full text-xs font-medium transition-all duration-200 ${priorityFilter === f ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/25' : 'bg-white/60 text-muted-foreground hover:bg-white/80 border border-border/40'}`}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Task Lists */}
        <div className="flex-1 overflow-y-auto px-5 pb-5">
          {filteredTasks.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
                <FiMessageSquare size={24} className="text-muted-foreground" />
              </div>
              <p className="text-sm font-medium text-foreground mb-1">No tasks yet</p>
              <p className="text-xs text-muted-foreground max-w-[200px]">Chat with your assistant to add your first task</p>
            </div>
          ) : (
            <>
              <CollapsibleSection
                title="To Do"
                icon={<FiCircle size={15} className="text-muted-foreground" />}
                count={todoTasks.length}
                defaultOpen={true}
              >
                {todoTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2 pl-3">No tasks to do</p>
                ) : todoTasks.map(t => <TaskCard key={t.id} task={t} />)}
              </CollapsibleSection>

              <CollapsibleSection
                title="In Progress"
                icon={<FiClock size={15} className="text-blue-500" />}
                count={inProgressTasks.length}
                defaultOpen={true}
              >
                {inProgressTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2 pl-3">No tasks in progress</p>
                ) : inProgressTasks.map(t => <TaskCard key={t.id} task={t} />)}
              </CollapsibleSection>

              <CollapsibleSection
                title="Done"
                icon={<FiCheckCircle size={15} className="text-emerald-600" />}
                count={doneTasks.length}
                defaultOpen={false}
              >
                {doneTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2 pl-3">No completed tasks</p>
                ) : doneTasks.map(t => <TaskCard key={t.id} task={t} />)}
              </CollapsibleSection>
            </>
          )}
        </div>

        {/* Agent Info */}
        <div className="px-5 py-3 border-t border-border/40 bg-white/30">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-foreground truncate">{AGENT_NAME}</p>
              <p className="text-[10px] text-muted-foreground truncate">{activeAgentId ? 'Processing your request...' : 'Ready'}</p>
            </div>
            <FiActivity size={14} className="text-muted-foreground flex-shrink-0" />
          </div>
        </div>
      </aside>

      {/* ──── Right Panel (Chat) ──── */}
      <main className="flex-1 h-full flex flex-col min-w-0">
        {/* Chat Header */}
        <div className="px-6 py-4 border-b border-border/40 bg-white/30 backdrop-blur-[16px] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-accent/15 flex items-center justify-center">
              <FiMessageSquare size={16} className="text-accent" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">Chat with TaskFlow</h2>
              <p className="text-xs text-muted-foreground">Describe tasks naturally, I will organize them for you</p>
            </div>
          </div>
          {displayMessages.length > 0 && (
            <button
              onClick={() => { setMessages([]); setTasks([]); setSessionId(crypto.randomUUID()) }}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors px-3 py-1.5 rounded-lg hover:bg-white/50"
            >
              <FiRefreshCw size={13} />
              New Chat
            </button>
          )}
        </div>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {displayMessages.length === 0 && !loading && (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-5">
                <FiZap size={28} className="text-primary" />
              </div>
              <h3 className="text-lg font-semibold text-foreground mb-2">Welcome to TaskFlow</h3>
              <p className="text-sm text-muted-foreground max-w-md mb-6">Tell me about your tasks in natural language. I can help you add, organize, prioritize, update, and track your tasks.</p>
              <div className="grid grid-cols-2 gap-2.5 max-w-sm">
                {[
                  { icon: <FiStar size={14} className="text-primary" />, text: 'Add a task' },
                  { icon: <FiList size={14} className="text-primary" />, text: 'List all tasks' },
                  { icon: <FiBarChart2 size={14} className="text-primary" />, text: 'Get summary' },
                  { icon: <FiEdit3 size={14} className="text-primary" />, text: 'Update status' },
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-2 p-3 rounded-xl bg-white/60 border border-border/30 text-sm text-muted-foreground">
                    {item.icon}
                    {item.text}
                  </div>
                ))}
              </div>
            </div>
          )}

          {displayMessages.map(msg => (
            <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className="max-w-[80%]">
                {/* Message bubble */}
                <div className={`px-4 py-3 rounded-2xl ${msg.role === 'user' ? 'bg-primary text-primary-foreground rounded-br-md shadow-md shadow-primary/15' : 'backdrop-blur-[16px] bg-white/75 border border-white/[0.18] rounded-bl-md shadow-sm text-foreground'}`}>
                  {msg.role === 'agent' ? renderMarkdown(msg.content) : (
                    <p className="text-sm">{msg.content}</p>
                  )}
                </div>

                {/* Inline task cards for agent messages */}
                {msg.role === 'agent' && Array.isArray(msg.tasks) && msg.tasks.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {msg.tasks.map(t => (
                      <TaskCard key={t?.id || crypto.randomUUID()} task={t} compact />
                    ))}
                  </div>
                )}

                {/* Summary card for agent messages */}
                {msg.role === 'agent' && msg.summary && typeof msg.summary === 'object' && (
                  <div className="mt-2">
                    <SummaryCard summary={msg.summary} />
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="backdrop-blur-[16px] bg-white/75 border border-white/[0.18] rounded-2xl rounded-bl-md shadow-sm">
                <TypingIndicator />
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Suggestion Chips */}
        <div className="px-6 pb-2">
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s, i) => (
              <button
                key={i}
                onClick={() => handleSend(s.label)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-white/60 border border-border/40 text-foreground hover:bg-white/90 hover:shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {s.icon}
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar */}
        <div className="px-6 pb-5 pt-2">
          <div className="flex items-center gap-3 p-2 pl-5 rounded-2xl backdrop-blur-[16px] bg-white/80 border border-border/50 shadow-md focus-within:shadow-lg focus-within:border-primary/30 transition-all duration-200">
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Tell me about your tasks..."
              disabled={loading}
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none disabled:opacity-50"
            />
            <button
              onClick={() => handleSend()}
              disabled={loading || !input.trim()}
              className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-200 shadow-sm shadow-primary/20 hover:shadow-md hover:shadow-primary/30"
            >
              {loading ? <FiLoader size={18} className="animate-spin" /> : <FiSend size={16} />}
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}

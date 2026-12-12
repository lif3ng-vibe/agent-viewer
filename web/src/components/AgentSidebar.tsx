/**
 * Left rail: agent overview cards (FR-1, doubles as the agent filter) and the
 * directory filter list merged from loaded sessions (requirement §8.3).
 */
import type { DataStatus } from '../lib/errors';
import type { DirectoryOption } from '../lib/directory';
import type { AgentInfo } from '../lib/types';
import { StatusPanel } from './StatusPanel';

export interface AgentSidebarProps {
  agents: AgentInfo[];
  agentsStatus: DataStatus;
  agentsErrorMessage: string | null;
  onRetryAgents: () => void;
  selectedAgentId: string | null;
  onSelectAgent: (agentId: string | null) => void;
  directoryOptions: DirectoryOption[];
  selectedDirName: string | null;
  onSelectDir: (dirName: string | null) => void;
}

const EXPECTED_PATHS = ['~/.claude/projects', '~/.codex/sessions', '~/.pi/agent/sessions'];

export function AgentSidebar(props: AgentSidebarProps) {
  const {
    agents,
    agentsStatus,
    agentsErrorMessage,
    onRetryAgents,
    selectedAgentId,
    onSelectAgent,
    directoryOptions,
    selectedDirName,
    onSelectDir,
  } = props;

  if (agentsStatus !== 'ready' && agentsStatus !== 'loading') {
    return (
      <div className="p-3">
        <StatusPanel
          variant={agentsStatus === 'parseError' ? 'parseError' : agentsStatus === 'unreachable' ? 'unreachable' : 'error'}
          description={agentsErrorMessage ?? undefined}
          actionLabel="重试"
          onAction={onRetryAgents}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 p-3">
      <section aria-labelledby="agents-heading">
        <h2 id="agents-heading" className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          Agent
        </h2>
        {agentsStatus === 'loading' ? (
          <p className="px-2 text-sm text-slate-500 dark:text-slate-400">正在检测 Agent…</p>
        ) : (
          <ul className="space-y-1.5">
            {agents.map((agent) => {
              const selected = selectedAgentId === agent.id;
              return (
                <li key={agent.id}>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`筛选 Agent：${agent.name}（${typeof agent.sessionCount === 'number' ? `${agent.sessionCount} 个会话` : '会话数未知'}）`}
                    onClick={() => onSelectAgent(selected ? null : agent.id)}
                    title={`${agent.name} — ${agent.sessionRootPath}`}
                    className={`w-full rounded-lg border px-2.5 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                      selected
                        ? 'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-medium">{agent.name}</span>
                      <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                        {typeof agent.sessionCount === 'number' ? `${agent.sessionCount} 会话` : '-'}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
                      {agent.sessionRootPath}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="dirs-heading">
        <h2 id="dirs-heading" className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          目录
        </h2>
        <ul className="space-y-1">
          <li>
            <button
              type="button"
              aria-pressed={selectedDirName === null}
              onClick={() => onSelectDir(null)}
              className="w-full truncate rounded-lg px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 aria-pressed:bg-slate-100 aria-pressed:font-medium dark:aria-pressed:bg-slate-800"
            >
              全部目录
            </button>
          </li>
          {directoryOptions.map((option) => {
            const selected = selectedDirName === option.dirName;
            return (
              <li key={option.dirName}>
                <button
                  type="button"
                  aria-pressed={selected}
                  aria-label={`筛选目录：${option.workingDir}（${option.count} 个会话）`}
                  onClick={() => onSelectDir(selected ? null : option.dirName)}
                  title={`${option.workingDir}${option.workingDirEstimated ? '（推测）' : ''} — ${option.dirName}`}
                  className="flex w-full items-center gap-2 truncate rounded-lg px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 hover:bg-slate-50 aria-pressed:bg-slate-100 aria-pressed:font-medium dark:hover:bg-slate-800 dark:aria-pressed:bg-slate-800"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {option.workingDir}
                    {option.workingDirEstimated && <span className="text-xs text-amber-600 dark:text-amber-400">（推测）</span>}
                  </span>
                  <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{option.count}</span>
                </button>
              </li>
            );
          })}
          {directoryOptions.length === 0 && (
            <li className="px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400">暂无目录（选项来自已加载的会话）</li>
          )}
        </ul>
      </section>

      {agentsStatus === 'ready' && agents.length === 0 && (
        <p className="px-2 text-xs text-slate-500 dark:text-slate-400">
          预期扫描路径：{EXPECTED_PATHS.join('、')}
        </p>
      )}
    </div>
  );
}

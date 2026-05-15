import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { TFunction } from 'i18next';
import { 
  CheckCircle, XCircle, Clock, AlertTriangle, 
  Code2, Filter, Calendar, ChevronDown
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Submission, SubmissionStatus } from '../types';

function getStatusConfig(t: TFunction): Record<SubmissionStatus, { icon: typeof CheckCircle; color: string; label: string }> {
  return {
    pending: { icon: Clock, color: 'text-gray-400', label: t('submissions.statusTypes.pending') },
    running: { icon: Clock, color: 'text-blue-400', label: t('submissions.statusTypes.running') },
    accepted: { icon: CheckCircle, color: 'text-green-400', label: t('submissions.statusTypes.accepted') },
    wrong_answer: { icon: XCircle, color: 'text-red-400', label: t('submissions.statusTypes.wrongAnswer') },
    time_limit: { icon: AlertTriangle, color: 'text-yellow-400', label: t('submissions.statusTypes.timeLimitExceeded') },
    memory_limit: { icon: AlertTriangle, color: 'text-orange-400', label: t('submissions.statusTypes.memoryLimitExceeded') },
    runtime_error: { icon: XCircle, color: 'text-red-400', label: t('submissions.statusTypes.runtimeError') },
    compile_error: { icon: XCircle, color: 'text-red-400', label: t('submissions.statusTypes.compileError') }
  };
}

// Mock submissions data
const mockSubmissions: Submission[] = [
  {
    id: 'sub-1',
    contestId: 'tsp-challenge',
    problemId: 'p1',
    userId: 'user-1',
    username: 'currentuser',
    language: 'python',
    code: 'import math\n\ndef nearest_neighbor(cities):\n    ...',
    status: 'accepted',
    score: 856000,
    executionTime: 12500,
    memoryUsed: 128,
    testCasesPassed: 4,
    totalTestCases: 4,
    submittedAt: new Date(Date.now() - 3600000)
  },
  {
    id: 'sub-2',
    contestId: 'tsp-challenge',
    problemId: 'p1',
    userId: 'user-1',
    username: 'currentuser',
    language: 'python',
    code: 'import random\n\ndef greedy_tsp(cities):\n    ...',
    status: 'accepted',
    score: 720000,
    executionTime: 8200,
    memoryUsed: 96,
    testCasesPassed: 4,
    totalTestCases: 4,
    submittedAt: new Date(Date.now() - 7200000)
  },
  {
    id: 'sub-3',
    contestId: 'blackbox-optimization',
    problemId: 'p1',
    userId: 'user-1',
    username: 'currentuser',
    language: 'python',
    code: 'from scipy.optimize import minimize\n\nclass Optimizer:\n    ...',
    status: 'accepted',
    score: 910000,
    executionTime: 45000,
    memoryUsed: 512,
    testCasesPassed: 4,
    totalTestCases: 4,
    submittedAt: new Date(Date.now() - 86400000)
  },
  {
    id: 'sub-4',
    contestId: 'blackbox-optimization',
    problemId: 'p1',
    userId: 'user-1',
    username: 'currentuser',
    language: 'python',
    code: 'import numpy as np\n\nclass Optimizer:\n    ...',
    status: 'time_limit',
    score: 0,
    executionTime: 120000,
    memoryUsed: 1024,
    testCasesPassed: 2,
    totalTestCases: 4,
    submittedAt: new Date(Date.now() - 172800000)
  }
];

function formatDate(date: Date): string {
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export default function SubmissionsPage() {
  const { t } = useTranslation();
  useAuth();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedSubmission, setExpandedSubmission] = useState<string | null>(null);
  
  const statusConfig = getStatusConfig(t);

  const filteredSubmissions = mockSubmissions.filter(sub => {
    if (statusFilter === 'all') return true;
    return sub.status === statusFilter;
  });

  const stats = {
    total: mockSubmissions.length,
    accepted: mockSubmissions.filter(s => s.status === 'accepted').length,
    avgScore: Math.round(mockSubmissions.reduce((acc, s) => acc + s.score, 0) / mockSubmissions.length)
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-white mb-2">{t('submissions.title')}</h1>
        <p className="text-gray-400">Track your contest submissions and results</p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="card-dark p-4 text-center">
          <p className="text-3xl font-bold text-white">{stats.total}</p>
          <p className="text-gray-400 text-sm">Total Submissions</p>
        </div>
        <div className="card-dark p-4 text-center">
          <p className="text-3xl font-bold text-green-400">{stats.accepted}</p>
          <p className="text-gray-400 text-sm">Accepted</p>
        </div>
        <div className="card-dark p-4 text-center">
          <p className="text-3xl font-bold gradient-text">{stats.avgScore}%</p>
          <p className="text-gray-400 text-sm">Average Score</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-4 mb-6">
        <div className="flex items-center gap-2">
          <Filter className="w-4 h-4 text-gray-500" />
          <span className="text-gray-400 text-sm">Filter by status:</span>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-dark py-1 px-3"
        >
          <option value="all">All Submissions</option>
          <option value="accepted">Accepted</option>
          <option value="wrong_answer">Wrong Answer</option>
          <option value="time_limit">Time Limit</option>
          <option value="runtime_error">Runtime Error</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {/* Submissions List */}
      <div className="space-y-4">
        {filteredSubmissions.map(submission => {
          const StatusIcon = statusConfig[submission.status].icon;
          const isExpanded = expandedSubmission === submission.id;
          
          return (
            <div 
              key={submission.id}
              className="card-dark overflow-hidden"
            >
              <div 
                className="p-4 flex items-center justify-between cursor-pointer hover:bg-gray-800/50 transition-colors"
                onClick={() => setExpandedSubmission(isExpanded ? null : submission.id)}
              >
                <div className="flex items-center gap-4">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                    submission.status === 'accepted' ? 'bg-green-900/50' :
                    submission.status === 'running' ? 'bg-blue-900/50' :
                    'bg-red-900/50'
                  }`}>
                    <StatusIcon className={`w-5 h-5 ${statusConfig[submission.status].color}`} />
                  </div>
                  
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`font-medium ${statusConfig[submission.status].color}`}>
                        {statusConfig[submission.status].label}
                      </span>
                      <span className="text-gray-500">•</span>
                      <Link 
                        to={`/contests/${submission.contestId}`}
                        className="text-gray-300 hover:text-purple-400"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {submission.contestId}
                      </Link>
                    </div>
                    <div className="flex items-center gap-3 text-sm text-gray-500 mt-1">
                      <span className="flex items-center gap-1">
                        <Code2 className="w-3 h-3" />
                        {submission.language}
                      </span>
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {formatDate(submission.submittedAt)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <p className="font-bold text-white">{submission.score} pts</p>
                    <p className="text-sm text-gray-500">
                      {submission.testCasesPassed}/{submission.totalTestCases} tests
                    </p>
                  </div>
                  
                  {submission.executionTime && (
                    <div className="text-right">
                      <p className="text-gray-300">{submission.executionTime}ms</p>
                      <p className="text-sm text-gray-500">{submission.memoryUsed}MB</p>
                    </div>
                  )}
                  
                  <ChevronDown className={`w-5 h-5 text-gray-500 transition-transform ${
                    isExpanded ? 'rotate-180' : ''
                  }`} />
                </div>
              </div>

              {isExpanded && (
                <div className="border-t border-gray-800 p-4 bg-gray-800/30">
                  <div className="grid grid-cols-2 gap-4 mb-4">
                    <div>
                      <p className="text-sm text-gray-500 mb-1">Problem</p>
                      <p className="text-gray-200">{submission.problemId}</p>
                    </div>
                    <div>
                      <p className="text-sm text-gray-500 mb-1">Submission ID</p>
                      <p className="text-gray-200 font-mono text-sm">{submission.id}</p>
                    </div>
                  </div>
                  
                  <div>
                    <p className="text-sm text-gray-500 mb-2">Code Preview</p>
                    <pre className="bg-gray-900 rounded-lg p-3 text-sm text-gray-300 overflow-x-auto">
                      {submission.code}
                    </pre>
                  </div>
                  
                  {submission.errorMessage && (
                    <div className="mt-4 p-3 bg-red-900/20 border border-red-800 rounded-lg">
                      <p className="text-sm text-red-400">{submission.errorMessage}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {filteredSubmissions.length === 0 && (
        <div className="text-center py-16">
          <Code2 className="w-16 h-16 text-gray-700 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-300 mb-2">No submissions found</h3>
          <p className="text-gray-500 mb-6">
            {statusFilter === 'all' 
              ? "You haven't made any submissions yet." 
              : "No submissions match your filter."}
          </p>
          <Link to="/contests" className="btn-primary">
            Browse Contests
          </Link>
        </div>
      )}
    </div>
  );
}

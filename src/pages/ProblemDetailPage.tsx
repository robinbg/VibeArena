import { useParams, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { 
  Clock, Play, BookOpen, FileText, ArrowLeft,
  AlertTriangle, CheckCircle, Code2, Download, 
  ChevronRight, Trophy, Database, Target, Brain,
  Sparkles, Zap, Copy
} from 'lucide-react';
import { useTranslatedContest } from '../hooks/useTranslatedContests';
import { useAuth } from '../contexts/AuthContext';
import { useEffect, useMemo, useState } from 'react';
import MarkdownView from '../components/MarkdownView';
import { listSubmissions, type Submission } from '../services/submissionService';

// Extended problem data for detailed view
const extendedProblemData: Record<string, {
  background?: string;
  detailedDescription?: string;
  scoring?: string;
  hints?: string[];
  resources?: { name: string; url: string; size?: string }[];
  submissionFormat?: string;
  notes?: string;
}> = {
  'tsp-challenge': {
    background: `旅行商问题（Traveling Salesman Problem, TSP）是组合优化领域最经典的 NP-hard 问题之一，由数学家 Karl Menger 于 1930 年代提出。尽管问题描述简单，但精确求解的计算复杂度随城市数量呈指数级增长。

TSP 在现实中有着广泛的应用：
- **物流配送**：快递路线规划、外卖骑手路径优化
- **芯片制造**：PCB 上钻孔顺序优化、芯片引线键合
- **基因组测序**：DNA 片段排列优化
- **天文观测**：望远镜观测目标调度

本次比赛鼓励使用 AI 辅助编程（Vibe Coding）来设计和实现你的优化算法。让 AI 成为你的编程搭档！`,
    detailedDescription: `**问题定义**

给定平面上 N 个城市的坐标，找到一条最短的哈密顿回路——即从某个城市出发，经过所有其他城市恰好一次，最后返回出发城市的路线。

**形式化描述**

设 N 个城市的坐标为 (x₁, y₁), (x₂, y₂), ..., (xₙ, yₙ)，寻找一个排列 π 使得：

Total Distance = Σᵢ₌₁ᴺ dist(π(i), π(i+1 mod N))

最小化，其中 dist(a, b) = √((xₐ - xᵦ)² + (yₐ - yᵦ)²) 为欧几里得距离。

**测试数据说明**

本题包含 4 组测试数据，规模递增：
| 测试组 | 城市数 N | 分值 | 难度 |
|--------|---------|------|------|
| Test 1 | 5 | 10 | 示例 |
| Test 2 | 100 | 300 | 中等 |
| Test 3 | 1,000 | 300 | 困难 |
| Test 4 | 5,000 | 390 | 极难 |

**注意事项**
1. 输出的城市编号必须是 1 到 N 的一个排列
2. 每个城市恰好出现一次
3. 回路隐式闭合（输出最后一个城市后自动连接回第一个城市）
4. 距离使用双精度浮点数计算`,
    scoring: `**评分方式：相对排名**

你的得分根据你的解与所有参赛者中最优解的比值计算：

\`\`\`
Score_per_case = 1,000,000 × (Best_Distance / Your_Distance)
\`\`\`

其中 Best_Distance 是该测试用例上所有有效提交中的最短距离。

**总分** = 各测试用例得分之和

**额外规则：**
- 输出不合法（城市重复、缺失等）的解得 0 分
- 允许多次提交，取最佳成绩
- 分数相同时，按 AI Token 消耗量升序排名（鼓励高效使用资源）
- 超时的解得 0 分`,
    resources: [
      { name: 'tsp_testcases.zip', url: '#', size: '1.5 MB' },
      { name: 'visualizer.html', url: '#', size: '52 KB' },
      { name: 'checker.py', url: '#', size: '6 KB' },
      { name: 'baseline_solution.py', url: '#', size: '3 KB' }
    ],
    submissionFormat: `你的程序应从标准输入读取数据，向标准输出写入结果。

**输入格式：**
\`\`\`
N
1 x₁ y₁
2 x₂ y₂
...
N xₙ yₙ
\`\`\`

**输出格式：**
\`\`\`
c₁ c₂ c₃ ... cₙ
\`\`\`
一行 N 个空格分隔的城市编号，表示访问顺序。`,
    hints: [
      '**贪心构造**：最近邻算法（Nearest Neighbor）是最简单的起步方案，时间复杂度 O(N²)',
      '**局部搜索**：2-opt 是最基础也最有效的改进方法——反转路径中的一段来消除交叉边',
      '**进阶方法**：3-opt、Or-opt 可以跳出 2-opt 的局部最优',
      '**元启发式**：模拟退火（Simulated Annealing）在 TSP 上表现极佳，注意退火参数的调节',
      '**高级算法**：Lin-Kernighan 及其改进版 LKH 是目前实际最强的 TSP 求解器之一',
      '**实现技巧**：预计算距离矩阵、使用邻域列表剪枝可以显著加速搜索'
    ],
    notes: `**推荐算法路线图（由简到难）：**

1. **入门** → 最近邻贪心（5分钟内可实现，获得基线分数）
2. **进阶** → 加上 2-opt 局部搜索（能显著改善解的质量）
3. **高手** → 模拟退火 + 2-opt/Or-opt 扰动（接近最优解）
4. **大师** → 实现 Lin-Kernighan 或遗传算法 + 局部搜索混合策略

**Vibe Coding 建议：**
- 让 AI 帮你实现 2-opt 的高效版本
- 用 AI 生成可视化代码来调试你的路径
- 让 AI 帮你分析不同参数的实验结果`
  },
  'blackbox-optimization': {
    background: `黑盒优化（Black-Box Optimization）是优化领域的核心问题之一。在实际工程中，我们经常面对无法获得解析表达式或梯度信息的目标函数：

- **超参数调优**：机器学习模型的超参数搜索（学习率、层数、正则化系数等）
- **仿真优化**：复杂物理仿真的参数校准（如流体力学、分子动力学）
- **工业设计**：产品形状优化、材料配方调优
- **自动化实验**：药物分子设计、化学合成路线优化

与传统优化不同，黑盒优化中你**只能观察函数值**，不能求导数。每次函数评估可能耗时数分钟甚至数小时，因此**样本效率**（用尽可能少的评估次数找到最优解）是核心挑战。

本比赛鼓励使用 AI 辅助来实现复杂的优化策略——从贝叶斯优化到进化算法，让 AI 成为你设计算法的助手！`,
    detailedDescription: `**问题定义**

给定一个黑盒函数 f: ℝᵈ → ℝ，你需要找到使 f(x) 最小的点 x*。

你**无法**获取以下信息：
- 函数的解析表达式
- 函数的梯度或海森矩阵
- 函数的凸性、光滑性等性质

你**唯一的交互方式**是：
- 提交查询点 x = (x₁, x₂, ..., xd)
- 获取函数值 f(x)（可能含有噪声）

**交互协议**

你的程序需要实现以下接口：

\`\`\`python
class Optimizer:
    def __init__(self, dim: int, budget: int, bounds: list[tuple[float, float]]):
        """初始化优化器
        dim: 搜索空间维度
        budget: 最大评估次数
        bounds: 每个维度的搜索范围 [(lo1, hi1), (lo2, hi2), ...]
        """
        pass
    
    def suggest(self) -> list[float]:
        """返回下一个要评估的查询点"""
        pass
    
    def observe(self, x: list[float], y: float):
        """接收一次评估的结果
        x: 查询点
        y: 函数值 f(x)
        """
        pass
    
    def best_solution(self) -> list[float]:
        """返回目前找到的最优解"""
        pass
\`\`\`

**测试函数特征**

本题包含 4 组测试，涵盖不同难度的黑盒函数：

| 测试组 | 维度 d | 预算 B | 函数特征 | 分值 |
|--------|--------|--------|---------|------|
| Test 1 | 2 | 100 | 单峰、光滑 | 100 |
| Test 2 | 5 | 500 | 多峰 | 250 |
| Test 3 | 10 | 2,000 | 多峰 + 噪声 | 300 |
| Test 4 | 20 | 10,000 | 高维 + 平台区域 | 350 |`,
    scoring: `**评分方式：相对排名**

对于每个测试用例，你的分数基于找到的最优函数值：

\`\`\`
Score = 1,000,000 × (Your_best - Worst_best) / (Best_best - Worst_best)
\`\`\`

其中：
- Your_best = 你找到的最小函数值
- Best_best = 所有参赛者中最小的函数值
- Worst_best = 所有参赛者中最大的"最优值"

**总分** = 各测试用例得分之和

**额外规则：**
- 超出查询预算 B 的查询将被忽略
- 返回超出搜索范围的点将被裁剪到边界
- 分数相同时，按查询次数升序排名（鼓励高效搜索）
- 程序超时或异常退出得 0 分`,
    resources: [
      { name: 'bbopt_starter_kit.zip', url: '#', size: '850 KB' },
      { name: 'evaluate_local.py', url: '#', size: '12 KB' },
      { name: 'sample_functions.py', url: '#', size: '5 KB' },
      { name: 'visualization_tools.py', url: '#', size: '8 KB' }
    ],
    submissionFormat: `提交你的 \`optimizer.py\` 文件，包含 \`Optimizer\` 类的实现：

\`\`\`python
class Optimizer:
    def __init__(self, dim, budget, bounds):
        # 初始化你的优化算法
        ...
    
    def suggest(self):
        # 返回下一个查询点 [x1, x2, ..., xd]
        ...
    
    def observe(self, x, y):
        # 接收评估结果
        ...
    
    def best_solution(self):
        # 返回当前最优解
        ...
\`\`\`

评测系统将循环调用 suggest → evaluate → observe 直到预算耗尽。`,
    hints: [
      '**随机搜索** → 均匀随机采样是最简单的基线，但效率低下',
      '**贝叶斯优化（BO）** → 使用高斯过程（GP）建立代理模型，通过 EI/UCB 等采集函数选择下一个评估点，在低维问题上非常有效',
      '**CMA-ES** → 协方差矩阵自适应进化策略，适合中等维度（5-20维），不需要梯度信息',
      '**拉丁超立方采样** → 用于初始探索阶段，比随机采样能更好地覆盖搜索空间',
      '**多策略集成** → 对不同维度的问题使用不同策略：低维用 BO，高维用 CMA-ES',
      '**注意维度诅咒** → 高维问题中，考虑降维技术（随机嵌入、特征选择）来减小搜索空间'
    ],
    notes: `**推荐策略路线图：**

1. **入门** → 随机搜索 + 最优记录（5分钟实现，获得基线分数）
2. **进阶** → 使用 scipy.optimize 或实现简单的进化策略
3. **高手** → 实现贝叶斯优化（GP + Expected Improvement）
4. **大师** → 自适应策略选择 + 多起点重启 + 维度分解

**可用的 Python 库：**
- \`scipy.optimize\` — 包含多种优化器
- \`scikit-learn\` — 高斯过程回归
- \`numpy\` — 数值计算基础

**Vibe Coding 建议：**
- 让 AI 帮你实现高斯过程和采集函数
- 用 AI 快速原型化不同的优化策略
- 让 AI 帮你生成超参数扫描和实验分析代码`
  }
};

export default function ProblemDetailPage() {
  const { t } = useTranslation();
  const { contestId, problemId } = useParams<{ contestId: string; problemId: string }>();
  const location = useLocation();
  const { isAuthenticated } = useAuth();
  const contest = useTranslatedContest(contestId || '');
  const [activeTab, setActiveTab] = useState<'statement' | 'resources' | 'submissions'>('statement');
  const [copiedExample, setCopiedExample] = useState<number | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(false);
  const [submissionsError, setSubmissionsError] = useState<string | null>(null);
  const problemIndex = parseInt(problemId || '0');
  const problem = contest?.problems[problemIndex];
  const extendedData = contest ? extendedProblemData[contest.id] || {} : {};
  const pathPrefix = location.pathname.startsWith('/mock') ? '/mock' : '';
  const sandboxPath = `${pathPrefix}/sandbox/${contestId}/problem/${problemIndex}`;
  const problemSubmissions = useMemo(
    () => submissions.filter((s) => String(s.problem_id) === String(problem?.id)),
    [submissions, problem?.id],
  );

  useEffect(() => {
    if (activeTab !== 'submissions' || !isAuthenticated || !contestId) return;
    let cancelled = false;
    setSubmissionsLoading(true);
    setSubmissionsError(null);
    listSubmissions({ contest_id: Number(contestId), limit: 100 })
      .then((rows) => {
        if (!cancelled) setSubmissions(rows);
      })
      .catch((err: unknown) => {
        if (!cancelled) setSubmissionsError((err as { message?: string })?.message ?? String(err));
      })
      .finally(() => {
        if (!cancelled) setSubmissionsLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, isAuthenticated, contestId]);

  if (!contest) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-white mb-2">{t('problem.notFound')}</h1>
        <Link to="/contests" className="btn-primary inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          {t('common.back')}
        </Link>
      </div>
    );
  }

  if (!problem) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center">
        <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold text-white mb-2">{t('problem.notFound')}</h1>
        <Link to={`/contests/${contestId}`} className="btn-primary inline-flex items-center gap-2">
          <ArrowLeft className="w-4 h-4" />
          {t('common.back')}
        </Link>
      </div>
    );
  }

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedExample(index);
    setTimeout(() => setCopiedExample(null), 2000);
  };

  const getModeIcon = () => {
    if (contest.mode === 'vibe') return <Sparkles className="w-4 h-4" />;
    if (contest.mode === 'hybrid') return <Zap className="w-4 h-4" />;
    return <Code2 className="w-4 h-4" />;
  };

  const getCategoryIcon = () => {
    if (contest.category === 'algorithm') return <Brain className="w-5 h-5" />;
    if (contest.category === 'heuristic') return <Target className="w-5 h-5" />;
    return <Database className="w-5 h-5" />;
  };

  return (
    <div className="min-h-screen bg-gray-950">
      {/* Header */}
      <div className="bg-gray-900 border-b border-gray-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-2 text-sm mb-4">
            <Link to="/contests" className="text-gray-400 hover:text-white transition-colors">
              {t('nav.contests')}
            </Link>
            <ChevronRight className="w-4 h-4 text-gray-600" />
            <Link to={`/contests/${contestId}`} className="text-gray-400 hover:text-white transition-colors">
              {contest.title}
            </Link>
            <ChevronRight className="w-4 h-4 text-gray-600" />
            <span className="text-white">{t('problem.problem')} {String.fromCharCode(65 + problemIndex)}</span>
          </nav>

          {/* Problem Title */}
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <span className="w-10 h-10 rounded-lg bg-purple-600 flex items-center justify-center text-white font-bold">
                  {String.fromCharCode(65 + problemIndex)}
                </span>
                <h1 className="text-2xl lg:text-3xl font-bold text-white">{problem.title}</h1>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <span className={`flex items-center gap-1 ${
                  contest.mode === 'vibe' ? 'text-purple-400' :
                  contest.mode === 'hybrid' ? 'text-orange-400' : 'text-blue-400'
                }`}>
                  {getModeIcon()}
                  {contest.mode === 'traditional' ? t('contest.mode.traditional') :
                   contest.mode === 'vibe' ? t('contest.mode.vibe') : t('contest.mode.hybrid')}
                </span>
                <span className="text-gray-400">•</span>
                <span className="flex items-center gap-1 text-gray-400">
                  <Clock className="w-4 h-4" />
                  {t('problem.timeLimit')}: {problem.timeLimit}ms
                </span>
                <span className="text-gray-400">•</span>
                <span className="text-gray-400">
                  {t('problem.memoryLimit')}: {problem.memoryLimit}MB
                </span>
                <span className="text-gray-400">•</span>
                <span className="text-purple-400 font-medium">
                  {problem.points} {t('problem.points')}
                </span>
              </div>
            </div>
            
            {isAuthenticated && (
              <Link
                to={sandboxPath}
                className="btn-primary flex items-center gap-2"
              >
                <Play className="w-4 h-4" />
                {t('problem.solve')}
              </Link>
            )}
          </div>

          {/* Tabs */}
          <div className="flex gap-6 mt-6 border-b border-gray-800 -mb-px">
            <button
              onClick={() => setActiveTab('statement')}
              className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'statement'
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <BookOpen className="w-4 h-4 inline-block mr-2" />
              {t('problem.statement')}
            </button>
            {extendedData.resources && (
              <button
                onClick={() => setActiveTab('resources')}
                className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === 'resources'
                    ? 'border-purple-500 text-purple-400'
                    : 'border-transparent text-gray-400 hover:text-white'
                }`}
              >
                <Database className="w-4 h-4 inline-block mr-2" />
                {t('problem.resources')}
              </button>
            )}
            <button
              onClick={() => setActiveTab('submissions')}
              className={`pb-3 px-1 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'submissions'
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              <FileText className="w-4 h-4 inline-block mr-2" />
              {t('problem.mySubmissions')}
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'statement' && (
          <div className="grid lg:grid-cols-4 gap-8">
            {/* Main Content */}
            <div className="lg:col-span-3 space-y-8">
              {/* Background */}
              {extendedData.background && (
                <section className="card-dark p-6">
                  <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                    {getCategoryIcon()}
                    {t('problem.background')}
                  </h2>
                  <MarkdownView source={extendedData.background} />
                </section>
              )}

              {/* Problem Statement */}
              <section className="card-dark p-6">
                <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-purple-400" />
                  {t('problem.description')}
                </h2>
                <MarkdownView
                  source={extendedData.detailedDescription || problem.description}
                />
              </section>

              {/* Input/Output Format */}
              <section className="card-dark p-6">
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="text-md font-bold text-white mb-3">{t('problem.inputFormat')}</h3>
                    <div className="bg-gray-800/50 rounded-lg p-4">
                      <pre className="text-gray-300 text-sm whitespace-pre-wrap font-mono">
                        {problem.inputFormat}
                      </pre>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-md font-bold text-white mb-3">{t('problem.outputFormat')}</h3>
                    <div className="bg-gray-800/50 rounded-lg p-4">
                      <pre className="text-gray-300 text-sm whitespace-pre-wrap font-mono">
                        {problem.outputFormat}
                      </pre>
                    </div>
                  </div>
                </div>
              </section>

              {/* Constraints */}
              <section className="card-dark p-6">
                <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-yellow-400" />
                  {t('problem.constraints')}
                </h2>
                <ul className="space-y-2">
                  {problem.constraints.map((constraint, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="text-purple-400 mt-1">•</span>
                      <code className="text-gray-300 font-mono text-sm">{constraint}</code>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Scoring */}
              {extendedData.scoring && (
                <section className="card-dark p-6">
                  <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-yellow-400" />
                    {t('problem.scoring')}
                  </h2>
                  <MarkdownView source={extendedData.scoring} />
                </section>
              )}

              {/* Examples */}
              {problem.examples && problem.examples.length > 0 && (
                <section className="card-dark p-6">
                  <h2 className="text-lg font-bold text-white mb-4">{t('problem.examples')}</h2>
                  <div className="space-y-6">
                    {problem.examples.map((example, i) => (
                      <div key={i} className="border border-gray-800 rounded-lg overflow-hidden">
                        <div className="bg-gray-800/50 px-4 py-2 flex items-center justify-between">
                          <span className="text-sm font-medium text-gray-300">
                            {t('problem.example')} {i + 1}
                          </span>
                        </div>
                        <div className="grid md:grid-cols-2">
                          <div className="p-4 border-r border-gray-800">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs text-gray-500 uppercase">{t('problem.input')}</span>
                              <button
                                onClick={() => copyToClipboard(example.input, i)}
                                className="text-gray-500 hover:text-white transition-colors"
                              >
                                {copiedExample === i ? (
                                  <CheckCircle className="w-4 h-4 text-green-400" />
                                ) : (
                                  <Copy className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                            <pre className="text-gray-200 font-mono text-sm whitespace-pre-wrap bg-gray-900 rounded p-3">
                              {example.input}
                            </pre>
                          </div>
                          <div className="p-4">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs text-gray-500 uppercase">{t('problem.output')}</span>
                            </div>
                            <pre className="text-gray-200 font-mono text-sm whitespace-pre-wrap bg-gray-900 rounded p-3">
                              {example.output}
                            </pre>
                          </div>
                        </div>
                        {example.explanation && (
                          <div className="px-4 py-3 bg-blue-900/20 border-t border-gray-800">
                            <span className="text-xs text-blue-400 uppercase mb-1 block">{t('problem.explanation')}</span>
                            <p className="text-gray-300 text-sm">{example.explanation}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Submission Format */}
              {extendedData.submissionFormat && (
                <section className="card-dark p-6">
                  <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
                    <FileText className="w-5 h-5 text-green-400" />
                    {t('problem.submissionFormat')}
                  </h2>
                  <div className="prose prose-invert max-w-none">
                    <pre className="text-gray-300 whitespace-pre-wrap text-sm">{extendedData.submissionFormat}</pre>
                  </div>
                </section>
              )}

              {/* Notes */}
              {(extendedData.notes || problem.hints) && (
                <section className="card-dark p-6">
                  <h2 className="text-lg font-bold text-white mb-4">{t('problem.notes')}</h2>
                  {extendedData.notes && <MarkdownView source={extendedData.notes} className="mb-4" />}
                </section>
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Quick Actions */}
              <div className="card-dark p-4 sticky top-24">
                <h3 className="text-sm font-medium text-gray-400 mb-4">{t('problem.quickActions')}</h3>
                <div className="space-y-2">
                  {isAuthenticated ? (
                    <Link
                      to={sandboxPath}
                      className="w-full btn-primary py-2.5 flex items-center justify-center gap-2"
                    >
                      <Play className="w-4 h-4" />
                      {t('problem.solve')}
                    </Link>
                  ) : (
                    <Link
                      to="/login"
                      className="w-full btn-primary py-2.5 flex items-center justify-center gap-2"
                    >
                      {t('common.login')}
                    </Link>
                  )}
                  <Link
                    to={`/leaderboard/${contestId}`}
                    className="w-full btn-secondary py-2.5 flex items-center justify-center gap-2"
                  >
                    <Trophy className="w-4 h-4" />
                    {t('leaderboard.title')}
                  </Link>
                </div>
              </div>

              {/* Hints */}
              {(extendedData.hints || problem.hints) && (
                <div className="card-dark p-4">
                  <h3 className="text-sm font-medium text-gray-400 mb-4 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-yellow-400" />
                    {t('problem.hints')}
                  </h3>
                  <ul className="space-y-3">
                    {(extendedData.hints || problem.hints || []).map((hint, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <span className="text-yellow-400 mt-0.5">💡</span>
                        <span className="text-gray-300">{hint}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Contest Info */}
              <div className="card-dark p-4">
                <h3 className="text-sm font-medium text-gray-400 mb-4">{t('problem.contestInfo')}</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-500">{t('contest.detail.difficulty')}</span>
                    <span className={`font-medium ${
                      contest.difficulty === 'easy' ? 'text-green-400' :
                      contest.difficulty === 'medium' ? 'text-yellow-400' :
                      contest.difficulty === 'hard' ? 'text-orange-400' : 'text-red-400'
                    }`}>
                      {contest.difficulty === 'easy' ? t('contest.difficulty.easy') :
                       contest.difficulty === 'medium' ? t('contest.difficulty.medium') :
                       contest.difficulty === 'hard' ? t('contest.difficulty.hard') : contest.difficulty}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-500">{t('problem.problems')}</span>
                    <span className="text-white">{contest.problems.length}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'resources' && extendedData.resources && (
          <div className="max-w-3xl">
            <div className="card-dark p-6">
              <h2 className="text-lg font-bold text-white mb-6 flex items-center gap-2">
                <Database className="w-5 h-5 text-purple-400" />
                {t('problem.downloadResources')}
              </h2>
              <div className="space-y-3">
                {extendedData.resources.map((resource, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between p-4 bg-gray-800/50 rounded-lg hover:bg-gray-800 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Download className="w-5 h-5 text-gray-400" />
                      <div>
                        <p className="text-white font-medium">{resource.name}</p>
                        {resource.size && (
                          <p className="text-gray-500 text-sm">{resource.size}</p>
                        )}
                      </div>
                    </div>
                    <button className="btn-secondary py-2 px-4 flex items-center gap-2">
                      <Download className="w-4 h-4" />
                      {t('common.download')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'submissions' && (
          <div className="max-w-3xl">
            {submissionsLoading ? (
              <div className="card-dark p-6 text-center text-gray-400">Loading submissions...</div>
            ) : submissionsError ? (
              <div className="card-dark p-6 text-center">
                <AlertTriangle className="w-10 h-10 text-red-400 mx-auto mb-3" />
                <p className="text-red-300">{submissionsError}</p>
              </div>
            ) : problemSubmissions.length > 0 ? (
              <div className="card-dark overflow-hidden">
                <div className="grid grid-cols-[80px_90px_1fr_70px_120px_90px] gap-3 px-4 py-3 border-b border-gray-800 text-xs uppercase text-gray-500">
                  <span>ID</span>
                  <span>Language</span>
                  <span>Status</span>
                  <span>Score</span>
                  <span>Submitted</span>
                  <span>Action</span>
                </div>
                {problemSubmissions.map((sub) => (
                  <div key={sub.id} className="grid grid-cols-[80px_90px_1fr_70px_120px_90px] gap-3 px-4 py-3 border-b border-gray-800/70 last:border-b-0 text-sm items-center">
                    <span className="font-mono text-gray-400">#{sub.id}</span>
                    <span className="font-mono text-cyan-300">{sub.language}</span>
                    <span className={sub.status === 'AC' ? 'text-green-400' : sub.status === 'Running' ? 'text-blue-400' : sub.status === 'Pending' ? 'text-gray-300' : 'text-red-300'}>
                      {sub.status}
                      {sub.error_message ? (
                        <span className="block text-xs text-gray-500 truncate">{sub.error_message}</span>
                      ) : null}
                    </span>
                    <span className="font-mono text-purple-300">{sub.score}</span>
                    <span className="text-gray-400">{new Date(sub.submitted_at).toLocaleString()}</span>
                    <Link
                      to={`${sandboxPath}?submission=${sub.id}`}
                      className="text-xs text-purple-300 hover:text-purple-200"
                    >
                      Load to IDE
                    </Link>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card-dark p-6 text-center">
                <FileText className="w-16 h-16 text-gray-700 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-300 mb-2">{t('submissions.noSubmissions')}</h3>
                <p className="text-gray-500 mb-6">{t('problem.noSubmissionsYet')}</p>
                <Link to={sandboxPath} className="btn-primary inline-flex items-center gap-2">
                  <Play className="w-4 h-4" />
                  {t('problem.startSolving')}
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

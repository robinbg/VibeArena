import { FileNode, ContestCategory } from '../types';
import { getLanguageById } from './languages';

export function generateSandboxFiles(category: ContestCategory, language: string): FileNode[] {
  const lang = getLanguageById(language);
  const ext = lang?.extension || '.py';
  
  switch (category) {
    case 'algorithm':
      return generateAlgorithmFiles(ext, language);
    case 'heuristic':
      return generateHeuristicFiles(ext, language);
    case 'data-science':
      return generateDataScienceFiles();
    default:
      return generateAlgorithmFiles(ext, language);
  }
}

function generateAlgorithmFiles(ext: string, language: string): FileNode[] {
  const lang = getLanguageById(language);
  
  // Generate run command based on language
  const getRunCmd = () => {
    switch (language) {
      case 'cpp': return './solution';
      case 'c': return './solution';
      case 'java': return 'java Solution';
      case 'python': 
      case 'pypy': return 'python3 src/solution.py';
      case 'go': return 'go run src/solution.go';
      case 'rust': return './solution';
      default: return 'python3 src/solution.py';
    }
  };

  const getCompileCmd = () => {
    switch (language) {
      case 'cpp': return 'g++ -O2 -std=c++17 -o solution src/solution.cpp';
      case 'c': return 'gcc -O2 -std=c11 -o solution src/solution.c -lm';
      case 'java': return 'javac src/Solution.java';
      case 'rust': return 'rustc -O -o solution src/solution.rs';
      default: return '';
    }
  };

  return [
    {
      id: 'src',
      name: 'src',
      type: 'folder',
      isOpen: true,
      children: [
        {
          id: 'solution',
          name: `solution${ext}`,
          type: 'file',
          language: lang?.monacoLanguage || 'python',
          content: lang?.template || '# Write your solution here\n'
        }
      ]
    },
    {
      id: 'samples',
      name: 'samples',
      type: 'folder',
      isOpen: true,
      children: [
        {
          id: 'input1',
          name: 'input_01.txt',
          type: 'file',
          language: 'plaintext',
          content: `9
-2 1 -3 4 -1 2 1 -5 4
`
        },
        {
          id: 'output1',
          name: 'output_01.txt',
          type: 'file',
          language: 'plaintext',
          content: `6
`
        },
        {
          id: 'input2',
          name: 'input_02.txt',
          type: 'file',
          language: 'plaintext',
          content: `5
1 2 3 4 5
`
        },
        {
          id: 'output2',
          name: 'output_02.txt',
          type: 'file',
          language: 'plaintext',
          content: `15
`
        },
        {
          id: 'input3',
          name: 'input_03.txt',
          type: 'file',
          language: 'plaintext',
          content: `3
-1 -2 -3
`
        },
        {
          id: 'output3',
          name: 'output_03.txt',
          type: 'file',
          language: 'plaintext',
          content: `-1
`
        }
      ]
    },
    {
      id: 'scripts',
      name: 'scripts',
      type: 'folder',
      children: [
        {
          id: 'test',
          name: 'test.sh',
          type: 'file',
          language: 'shell',
          content: `#!/bin/bash
# Self-testing script for algorithm contest
# Usage: bash scripts/test.sh

set -e

SOLUTION_CMD="${getRunCmd()}"
COMPILE_CMD="${getCompileCmd()}"

echo "================================"
echo "  Algorithm Contest Test Runner"
echo "================================"
echo ""

# Compile if needed
if [ -n "$COMPILE_CMD" ]; then
    echo "[*] Compiling..."
    $COMPILE_CMD
    echo "[✓] Compilation successful"
    echo ""
fi

# Run all sample tests
PASSED=0
FAILED=0

for input_file in samples/input_*.txt; do
    test_num=$(echo $input_file | grep -o '[0-9]\\+')
    output_file="samples/output_\${test_num}.txt"
    
    if [ ! -f "$output_file" ]; then
        continue
    fi
    
    echo -n "Test #$test_num: "
    
    # Run solution and capture output
    actual_output=$(timeout 5s $SOLUTION_CMD < "$input_file" 2>/dev/null || echo "TLE/RE")
    expected_output=$(cat "$output_file")
    
    # Compare outputs (ignoring trailing whitespace)
    if [ "$(echo "$actual_output" | tr -d '[:space:]')" = "$(echo "$expected_output" | tr -d '[:space:]')" ]; then
        echo "✓ PASSED"
        ((PASSED++))
    else
        echo "✗ FAILED"
        echo "  Expected: $expected_output"
        echo "  Got:      $actual_output"
        ((FAILED++))
    fi
done

echo ""
echo "================================"
echo "Results: $PASSED passed, $FAILED failed"
echo "================================"

if [ $FAILED -eq 0 ]; then
    echo "All tests passed! Ready to submit."
    exit 0
else
    echo "Some tests failed. Please fix your solution."
    exit 1
fi
`
        },
        {
          id: 'test_single',
          name: 'test_single.py',
          type: 'file',
          language: 'python',
          content: `#!/usr/bin/env python3
"""
Single test case runner with detailed comparison
Usage: python3 scripts/test_single.py <test_number>
"""
import subprocess
import sys
import os

def run_test(test_num: int):
    input_file = f"samples/input_{test_num:02d}.txt"
    output_file = f"samples/output_{test_num:02d}.txt"
    
    if not os.path.exists(input_file):
        print(f"Error: {input_file} not found")
        return False
    
    if not os.path.exists(output_file):
        print(f"Error: {output_file} not found")
        return False
    
    print(f"\\n{'='*50}")
    print(f"Running Test #{test_num}")
    print(f"{'='*50}")
    
    # Read input
    with open(input_file, 'r') as f:
        input_data = f.read()
    print(f"\\nInput:\\n{input_data}")
    
    # Run solution
    try:
        result = subprocess.run(
            ['python3', 'src/solution.py'],
            input=input_data,
            capture_output=True,
            text=True,
            timeout=5
        )
        actual = result.stdout.strip()
        stderr = result.stderr.strip()
    except subprocess.TimeoutExpired:
        print("❌ Time Limit Exceeded (5s)")
        return False
    except Exception as e:
        print(f"❌ Runtime Error: {e}")
        return False
    
    if stderr:
        print(f"Stderr:\\n{stderr}")
    
    # Read expected output
    with open(output_file, 'r') as f:
        expected = f.read().strip()
    
    print(f"Expected Output:\\n{expected}")
    print(f"\\nActual Output:\\n{actual}")
    
    if actual == expected:
        print("\\n✅ PASSED")
        return True
    else:
        print("\\n❌ FAILED")
        return False

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 scripts/test_single.py <test_number>")
        print("Example: python3 scripts/test_single.py 1")
        sys.exit(1)
    
    test_num = int(sys.argv[1])
    success = run_test(test_num)
    sys.exit(0 if success else 1)
`
        }
      ]
    },
    {
      id: 'readme',
      name: 'README.md',
      type: 'file',
      language: 'markdown',
      content: `# Algorithm Contest Sandbox

## 📁 Project Structure
\`\`\`
├── src/
│   └── solution${ext}      # Your solution code
├── samples/
│   ├── input_01.txt        # Sample input 1
│   ├── output_01.txt       # Expected output 1
│   ├── input_02.txt        # Sample input 2
│   ├── output_02.txt       # Expected output 2
│   └── ...
└── scripts/
    ├── test.sh             # Run all sample tests
    └── test_single.py      # Run single test with details
\`\`\`

## 🚀 Quick Start

### Run All Tests
\`\`\`bash
bash scripts/test.sh
\`\`\`

### Run Single Test
\`\`\`bash
python3 scripts/test_single.py 1
\`\`\`

### Manual Testing
\`\`\`bash
${getRunCmd()} < samples/input_01.txt
\`\`\`

## 💡 Tips
- Test locally before submitting
- Check edge cases (empty input, large numbers, etc.)
- Mind the time complexity
- Read the problem constraints carefully
`
    }
  ];
}

function generateHeuristicFiles(ext: string, language: string): FileNode[] {
  const lang = getLanguageById(language);
  
  return [
    {
      id: 'src',
      name: 'src',
      type: 'folder',
      isOpen: true,
      children: [
        {
          id: 'solution',
          name: `solution${ext}`,
          type: 'file',
          language: lang?.monacoLanguage || 'python',
          content: lang?.template || '# Write your solution here\n'
        }
      ]
    },
    {
      id: 'tools',
      name: 'tools',
      type: 'folder',
      isOpen: true,
      children: [
        {
          id: 'judge',
          name: 'judge.py',
          type: 'file',
          language: 'python',
          content: `#!/usr/bin/env python3
"""
Local Judge for Heuristic Contest
- Validates solution format and constraints
- Calculates score based on evaluation metric

Usage: python3 tools/judge.py <input_file> <output_file>
"""
import sys
import os

class JudgeResult:
    def __init__(self, valid: bool, score: float, message: str):
        self.valid = valid
        self.score = score
        self.message = message

def parse_input(input_file: str) -> dict:
    """Parse the input file and return problem parameters"""
    with open(input_file, 'r') as f:
        lines = f.readlines()
    
    # Example: Parse first line as N, K
    first_line = lines[0].strip().split()
    n, k = int(first_line[0]), int(first_line[1])
    
    # Parse remaining data
    data = []
    for i in range(1, n + 1):
        if i < len(lines):
            data.append(list(map(int, lines[i].strip().split())))
    
    return {
        'n': n,
        'k': k,
        'data': data
    }

def parse_output(output_file: str) -> list:
    """Parse the solution output file"""
    with open(output_file, 'r') as f:
        lines = f.readlines()
    
    solution = []
    for line in lines:
        line = line.strip()
        if line:
            solution.append(list(map(int, line.split())))
    
    return solution

def validate_solution(problem: dict, solution: list) -> tuple[bool, str]:
    """
    Validate that the solution meets all constraints
    Returns (is_valid, error_message)
    """
    # Example validation rules - customize for your problem
    
    # Check solution is not empty
    if not solution:
        return False, "Solution is empty"
    
    # Check all values are in valid range
    for row in solution:
        for val in row:
            if val < 0 or val >= problem['n']:
                return False, f"Invalid value {val}: must be in [0, {problem['n']-1}]"
    
    # Add more validation rules as needed
    # ...
    
    return True, "OK"

def calculate_score(problem: dict, solution: list) -> float:
    """
    Calculate the score for a valid solution
    Higher is better (will be normalized to 0-1M range)
    """
    # Example scoring function - customize for your problem
    score = 0.0
    
    # Example: Sum of all values as score
    for row in solution:
        score += sum(row)
    
    # Normalize to reasonable range
    max_possible = problem['n'] * problem['k'] * 100
    normalized_score = (score / max_possible) * 1000000
    
    return normalized_score

def judge(input_file: str, output_file: str) -> JudgeResult:
    """Main judge function"""
    # Parse input
    try:
        problem = parse_input(input_file)
    except Exception as e:
        return JudgeResult(False, 0, f"Failed to parse input: {e}")
    
    # Parse output
    try:
        solution = parse_output(output_file)
    except Exception as e:
        return JudgeResult(False, 0, f"Failed to parse output: {e}")
    
    # Validate solution
    is_valid, error_msg = validate_solution(problem, solution)
    if not is_valid:
        return JudgeResult(False, 0, f"Invalid solution: {error_msg}")
    
    # Calculate score
    score = calculate_score(problem, solution)
    
    return JudgeResult(True, score, "OK")

def main():
    if len(sys.argv) < 3:
        print("Usage: python3 tools/judge.py <input_file> <output_file>")
        print("Example: python3 tools/judge.py data/input_00.txt my_output.txt")
        sys.exit(1)
    
    input_file = sys.argv[1]
    output_file = sys.argv[2]
    
    if not os.path.exists(input_file):
        print(f"Error: Input file '{input_file}' not found")
        sys.exit(1)
    
    if not os.path.exists(output_file):
        print(f"Error: Output file '{output_file}' not found")
        sys.exit(1)
    
    result = judge(input_file, output_file)
    
    print("=" * 50)
    print("  Heuristic Contest Local Judge")
    print("=" * 50)
    print(f"Input:  {input_file}")
    print(f"Output: {output_file}")
    print("-" * 50)
    
    if result.valid:
        print(f"Status: ✅ VALID")
        print(f"Score:  {result.score:,.0f}")
    else:
        print(f"Status: ❌ INVALID")
        print(f"Reason: {result.message}")
    
    print("=" * 50)

if __name__ == "__main__":
    main()
`
        },
        {
          id: 'run_all',
          name: 'run_all.py',
          type: 'file',
          language: 'python',
          content: `#!/usr/bin/env python3
"""
Run solution on all test cases and calculate total score
Usage: python3 tools/run_all.py
"""
import subprocess
import os
import sys
from judge import judge

def run_solution(input_file: str, output_file: str) -> bool:
    """Run the solution on input and save output"""
    try:
        with open(input_file, 'r') as f:
            input_data = f.read()
        
        result = subprocess.run(
            ['python3', 'src/solution.py'],
            input=input_data,
            capture_output=True,
            text=True,
            timeout=30  # 30 second timeout per test
        )
        
        with open(output_file, 'w') as f:
            f.write(result.stdout)
        
        return True
    except subprocess.TimeoutExpired:
        print(f"  ⚠️ Timeout on {input_file}")
        return False
    except Exception as e:
        print(f"  ❌ Error: {e}")
        return False

def main():
    print("=" * 60)
    print("  Heuristic Contest - Run All Tests")
    print("=" * 60)
    print("")
    
    # Create output directory if not exists
    os.makedirs('output', exist_ok=True)
    
    # Find all input files
    input_files = sorted([f for f in os.listdir('data') if f.startswith('input_')])
    
    if not input_files:
        print("No input files found in data/ directory")
        sys.exit(1)
    
    total_score = 0
    results = []
    
    for input_name in input_files:
        test_id = input_name.replace('input_', '').replace('.txt', '')
        input_path = f"data/{input_name}"
        output_path = f"output/output_{test_id}.txt"
        
        print(f"Test {test_id}: ", end="", flush=True)
        
        # Run solution
        if not run_solution(input_path, output_path):
            results.append((test_id, 0, "Runtime Error"))
            continue
        
        # Judge output
        result = judge(input_path, output_path)
        
        if result.valid:
            print(f"✅ Score: {result.score:,.0f}")
            total_score += result.score
            results.append((test_id, result.score, "OK"))
        else:
            print(f"❌ {result.message}")
            results.append((test_id, 0, result.message))
    
    print("")
    print("=" * 60)
    print(f"  Total Score: {total_score:,.0f}")
    print("=" * 60)
    
    # Save score log
    with open('output/scores.txt', 'w') as f:
        f.write(f"Total Score: {total_score}\\n\\n")
        for test_id, score, msg in results:
            f.write(f"Test {test_id}: {score} ({msg})\\n")
    
    print(f"\\nScores saved to output/scores.txt")

if __name__ == "__main__":
    main()
`
        },
        {
          id: 'visualizer',
          name: 'visualizer.py',
          type: 'file',
          language: 'python',
          content: `#!/usr/bin/env python3
"""
Solution Visualizer for debugging
Usage: python3 tools/visualizer.py <input_file> [output_file]
"""
import sys
import os

try:
    import matplotlib.pyplot as plt
    import numpy as np
    HAS_MATPLOTLIB = True
except ImportError:
    HAS_MATPLOTLIB = False
    print("Warning: matplotlib not installed. Visualization disabled.")

def visualize(input_file: str, output_file: str = None):
    """Visualize the problem and solution"""
    if not HAS_MATPLOTLIB:
        print("Please install matplotlib: pip install matplotlib")
        return
    
    # Parse input
    with open(input_file, 'r') as f:
        lines = f.readlines()
    
    # Example: Parse as point coordinates
    first_line = lines[0].strip().split()
    n = int(first_line[0])
    
    points = []
    for i in range(1, min(n + 1, len(lines))):
        coords = list(map(float, lines[i].strip().split()))
        if len(coords) >= 2:
            points.append((coords[0], coords[1]))
    
    # Create figure
    fig, ax = plt.subplots(figsize=(10, 10))
    
    # Plot points
    if points:
        xs, ys = zip(*points)
        ax.scatter(xs, ys, c='blue', s=50, zorder=5)
        
        # Add labels
        for i, (x, y) in enumerate(points):
            ax.annotate(str(i), (x, y), textcoords="offset points", 
                       xytext=(5, 5), fontsize=8)
    
    # If output file provided, visualize solution
    if output_file and os.path.exists(output_file):
        with open(output_file, 'r') as f:
            solution_lines = f.readlines()
        
        # Example: Draw path if solution is sequence of indices
        path = []
        for line in solution_lines:
            try:
                path.extend(map(int, line.strip().split()))
            except:
                pass
        
        if path and points:
            for i in range(len(path) - 1):
                if path[i] < len(points) and path[i+1] < len(points):
                    x1, y1 = points[path[i]]
                    x2, y2 = points[path[i+1]]
                    ax.plot([x1, x2], [y1, y2], 'r-', linewidth=1, zorder=1)
    
    ax.set_title(f"Visualization: {os.path.basename(input_file)}")
    ax.grid(True, alpha=0.3)
    ax.set_aspect('equal')
    
    output_img = 'visualization.png'
    plt.savefig(output_img, dpi=150, bbox_inches='tight')
    plt.close()
    
    print(f"Visualization saved to {output_img}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python3 tools/visualizer.py <input_file> [output_file]")
        sys.exit(1)
    
    input_file = sys.argv[1]
    output_file = sys.argv[2] if len(sys.argv) > 2 else None
    
    visualize(input_file, output_file)
`
        }
      ]
    },
    {
      id: 'data',
      name: 'data',
      type: 'folder',
      children: [
        {
          id: 'input00',
          name: 'input_00.txt',
          type: 'file',
          language: 'plaintext',
          content: `10 5
0 0
10 20
30 15
25 40
50 30
45 10
60 50
80 25
70 60
90 45
`
        },
        {
          id: 'input01',
          name: 'input_01.txt',
          type: 'file',
          language: 'plaintext',
          content: `20 8
5 5
15 10
25 20
35 15
45 30
55 25
65 40
75 35
85 50
95 45
10 55
20 60
30 70
40 65
50 80
60 75
70 85
80 80
90 90
100 85
`
        }
      ]
    },
    {
      id: 'output',
      name: 'output',
      type: 'folder',
      children: [
        {
          id: 'gitkeep',
          name: '.gitkeep',
          type: 'file',
          language: 'plaintext',
          content: ''
        }
      ]
    },
    {
      id: 'readme',
      name: 'README.md',
      type: 'file',
      language: 'markdown',
      content: `# Heuristic Contest Sandbox

## 📁 Project Structure
\`\`\`
├── src/
│   └── solution${ext}      # Your solution code
├── tools/
│   ├── judge.py            # Local judge (validation + scoring)
│   ├── run_all.py          # Run all tests and calculate total score
│   └── visualizer.py       # Visualize solution for debugging
├── data/
│   ├── input_00.txt        # Test input 0
│   ├── input_01.txt        # Test input 1
│   └── ...
└── output/
    └── (your outputs)
\`\`\`

## 🚀 Quick Start

### Run Solution on Single Test
\`\`\`bash
python3 src/solution.py < data/input_00.txt > output/output_00.txt
\`\`\`

### Judge Your Output
\`\`\`bash
python3 tools/judge.py data/input_00.txt output/output_00.txt
\`\`\`

### Run All Tests and Get Total Score
\`\`\`bash
python3 tools/run_all.py
\`\`\`

### Visualize Solution
\`\`\`bash
python3 tools/visualizer.py data/input_00.txt output/output_00.txt
\`\`\`

## 📊 Scoring
- Your score is calculated by the judge based on the quality of your solution
- Higher scores are better
- The final ranking is based on relative scoring against other participants
- Multiple submissions allowed - only your best score counts

## 💡 Tips
1. Start with a simple greedy solution for a baseline
2. Use local search (2-opt, swap, etc.) to improve
3. Try simulated annealing or genetic algorithms
4. Visualize your solution to find improvement opportunities
5. Profile your code to maximize iterations within time limit
`
    }
  ];
}

function generateDataScienceFiles(): FileNode[] {
  return [
    {
      id: 'solution',
      name: 'solution.py',
      type: 'file',
      language: 'python',
      content: `#!/usr/bin/env python3
"""
Data Science Contest Solution
==============================
实现 predict 函数，系统将自动调用此函数进行评测。

重要说明:
- predict 函数会被评测系统自动调用
- 输入: test_df (pandas DataFrame) - 测试数据，不包含 target 列
- 输出: predictions (numpy array 或 list) - 预测结果
- 你可以在 fit 函数中训练模型，该函数在 predict 之前被调用
- 训练数据路径: data/train.csv
"""
import pandas as pd
import numpy as np
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.preprocessing import StandardScaler, LabelEncoder
import warnings
warnings.filterwarnings('ignore')

# ============================================================
# 全局变量 - 用于存储训练好的模型和预处理器
# ============================================================
model = None
scaler = None
feature_cols = None

def fit(train_df: pd.DataFrame) -> None:
    """
    训练模型
    
    此函数在 predict 之前被调用，用于训练模型。
    训练好的模型应存储在全局变量中，供 predict 使用。
    
    Args:
        train_df: 训练数据 DataFrame，包含 target 列
    """
    global model, scaler, feature_cols
    
    # 识别特征列（排除 id 和 target）
    feature_cols = [col for col in train_df.columns if col not in ['id', 'target']]
    
    X = train_df[feature_cols].copy()
    y = train_df['target']
    
    # 数据预处理
    # 1. 处理缺失值
    X = X.fillna(X.median())
    
    # 2. 特征标准化
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(X)
    
    # 3. 训练模型
    model = RandomForestClassifier(
        n_estimators=100,
        max_depth=10,
        random_state=42,
        n_jobs=-1
    )
    model.fit(X_scaled, y)


def predict(test_df: pd.DataFrame) -> np.ndarray:
    """
    预测函数 - 评测系统将调用此函数
    
    Args:
        test_df: 测试数据 DataFrame，不包含 target 列
        
    Returns:
        predictions: numpy array，预测结果
    """
    global model, scaler, feature_cols
    
    # 如果模型未训练，先训练
    if model is None:
        train_df = pd.read_csv('data/train.csv')
        fit(train_df)
    
    # 准备特征
    X = test_df[feature_cols].copy()
    
    # 应用相同的预处理
    X = X.fillna(X.median())
    X_scaled = scaler.transform(X)
    
    # 预测
    predictions = model.predict(X_scaled)
    
    return predictions


# ============================================================
# 本地测试代码 - 仅在本地运行时执行
# ============================================================
if __name__ == "__main__":
    print("=" * 60)
    print("  Local Testing - solution.py")
    print("=" * 60)
    
    # 加载数据
    train_df = pd.read_csv('data/train.csv')
    val_df = pd.read_csv('data/validation.csv')
    
    print(f"Training samples: {len(train_df)}")
    print(f"Validation samples: {len(val_df)}")
    print("")
    
    # 训练模型
    print("Training model...")
    fit(train_df)
    print("Model trained successfully!")
    print("")
    
    # 在验证集上预测
    print("Predicting on validation set...")
    val_features = val_df.drop(columns=['target'])
    predictions = predict(val_features)
    
    # 计算分数
    from sklearn.metrics import f1_score, accuracy_score
    f1 = f1_score(val_df['target'], predictions, average='weighted')
    acc = accuracy_score(val_df['target'], predictions)
    
    print(f"Validation Accuracy: {acc:.4f}")
    print(f"Validation F1 Score: {f1:.4f}")
    print("")
    print("=" * 60)
    print("Ready to submit!")
    print("=" * 60)
`
    },
    {
      id: 'notebooks',
      name: 'notebooks',
      type: 'folder',
      children: [
        {
          id: 'eda',
          name: '01_eda.ipynb',
          type: 'file',
          language: 'python',
          content: `{
 "cells": [
  {
   "cell_type": "markdown",
   "metadata": {},
   "source": ["# Exploratory Data Analysis\\n", "\\n", "分析数据集的结构和特征分布"]
  },
  {
   "cell_type": "code",
   "execution_count": null,
   "metadata": {},
   "source": ["import pandas as pd\\n", "import numpy as np\\n", "import matplotlib.pyplot as plt\\n", "import seaborn as sns\\n", "\\n", "train_df = pd.read_csv('../data/train.csv')\\n", "val_df = pd.read_csv('../data/validation.csv')\\n", "\\n", "print(f'Training: {len(train_df)} samples')\\n", "print(f'Validation: {len(val_df)} samples')\\n", "train_df.head()"]
  },
  {
   "cell_type": "code",
   "execution_count": null,
   "metadata": {},
   "source": ["# 数据统计\\n", "train_df.describe()"]
  },
  {
   "cell_type": "code",
   "execution_count": null,
   "metadata": {},
   "source": ["# 目标分布\\n", "train_df['target'].value_counts().plot(kind='bar')\\n", "plt.title('Target Distribution')\\n", "plt.show()"]
  }
 ],
 "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"}},
 "nbformat": 4,
 "nbformat_minor": 4
}`
        }
      ]
    },
    {
      id: 'scripts',
      name: 'scripts',
      type: 'folder',
      isOpen: true,
      children: [
        {
          id: 'evaluate',
          name: 'evaluate.py',
          type: 'file',
          language: 'python',
          content: `#!/usr/bin/env python3
"""
Local Evaluation Script
=======================
模拟评测系统，调用 solution.py 中的 predict 函数进行评测。

Usage: python3 scripts/evaluate.py
"""
import pandas as pd
import numpy as np
from sklearn.metrics import f1_score, accuracy_score, classification_report
import sys
import os
import importlib.util
import time

# ============================================
# 评测指标配置（与官方评测相同）
METRIC = 'f1'  # Options: 'f1', 'accuracy'
# ============================================

def load_solution_module():
    """动态加载 solution.py 模块"""
    spec = importlib.util.spec_from_file_location("solution", "solution.py")
    solution = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(solution)
    return solution

def evaluate_predictions(y_true, y_pred) -> float:
    """计算评测指标"""
    if METRIC == 'f1':
        return f1_score(y_true, y_pred, average='weighted')
    elif METRIC == 'accuracy':
        return accuracy_score(y_true, y_pred)
    else:
        raise ValueError(f"Unknown metric: {METRIC}")

def main():
    print("=" * 60)
    print("  VibeArena Data Science - Local Evaluation")
    print("=" * 60)
    print("")
    
    # 检查 solution.py 是否存在
    if not os.path.exists("solution.py"):
        print("❌ Error: solution.py not found")
        print("   Please make sure solution.py is in the root directory")
        sys.exit(1)
    
    # 加载数据
    print("[1/4] Loading data...")
    train_df = pd.read_csv('data/train.csv')
    val_df = pd.read_csv('data/validation.csv')
    print(f"      Training: {len(train_df)} samples")
    print(f"      Validation: {len(val_df)} samples")
    
    # 加载 solution 模块
    print("[2/4] Loading solution.py...")
    try:
        solution = load_solution_module()
    except Exception as e:
        print(f"❌ Error loading solution.py: {e}")
        sys.exit(1)
    
    # 检查必要的函数
    if not hasattr(solution, 'predict'):
        print("❌ Error: solution.py must define a 'predict' function")
        sys.exit(1)
    
    # 调用 fit 函数（如果存在）
    print("[3/4] Training model...")
    start_time = time.time()
    if hasattr(solution, 'fit'):
        try:
            solution.fit(train_df)
        except Exception as e:
            print(f"❌ Error in fit(): {e}")
            sys.exit(1)
    train_time = time.time() - start_time
    print(f"      Training completed in {train_time:.2f}s")
    
    # 调用 predict 函数
    print("[4/4] Predicting on validation set...")
    val_features = val_df.drop(columns=['target'])
    start_time = time.time()
    try:
        predictions = solution.predict(val_features)
    except Exception as e:
        print(f"❌ Error in predict(): {e}")
        sys.exit(1)
    predict_time = time.time() - start_time
    print(f"      Prediction completed in {predict_time:.2f}s")
    
    # 验证预测结果
    predictions = np.array(predictions)
    if len(predictions) != len(val_df):
        print(f"❌ Error: Expected {len(val_df)} predictions, got {len(predictions)}")
        sys.exit(1)
    
    # 计算分数
    y_true = val_df['target'].values
    score = evaluate_predictions(y_true, predictions)
    
    print("")
    print("=" * 60)
    print(f"  📊 Validation Score ({METRIC.upper()}): {score:.6f}")
    print("=" * 60)
    print("")
    print("Classification Report:")
    print(classification_report(y_true, predictions))
    print("")
    print("✅ Ready to submit! Your solution.py will be evaluated")
    print("   on the hidden test set with the same metric.")

if __name__ == "__main__":
    main()
`
        }
      ]
    },
    {
      id: 'data',
      name: 'data',
      type: 'folder',
      isOpen: true,
      children: [
        {
          id: 'train',
          name: 'train.csv',
          type: 'file',
          language: 'plaintext',
          content: `id,feature1,feature2,feature3,feature4,feature5,target
1,0.52,1.23,0.81,2.15,0.43,1
2,0.31,0.92,1.12,1.87,0.67,0
3,0.73,1.54,0.62,2.41,0.29,1
4,0.19,0.68,1.45,1.23,0.88,0
5,0.88,1.89,0.33,2.76,0.15,1
6,0.45,1.01,0.97,1.95,0.52,0
7,0.67,1.42,0.55,2.33,0.38,1
8,0.28,0.79,1.28,1.54,0.73,0
9,0.91,1.95,0.28,2.88,0.11,1
10,0.38,0.88,1.18,1.67,0.64,0
11,0.76,1.61,0.48,2.52,0.24,1
12,0.22,0.73,1.38,1.38,0.79,0
13,0.83,1.78,0.39,2.65,0.19,1
14,0.41,0.95,1.05,1.82,0.58,0
15,0.69,1.48,0.58,2.39,0.35,1
16,0.25,0.76,1.32,1.45,0.76,0
17,0.86,1.84,0.35,2.71,0.16,1
18,0.34,0.85,1.22,1.61,0.69,0
19,0.78,1.67,0.45,2.58,0.21,1
20,0.16,0.65,1.48,1.19,0.91,0
`
        },
        {
          id: 'validation',
          name: 'validation.csv',
          type: 'file',
          language: 'plaintext',
          content: `id,feature1,feature2,feature3,feature4,feature5,target
101,0.55,1.28,0.76,2.21,0.40,1
102,0.33,0.95,1.08,1.92,0.63,0
103,0.71,1.51,0.65,2.38,0.31,1
104,0.21,0.71,1.42,1.29,0.85,0
105,0.85,1.82,0.36,2.69,0.17,1
106,0.47,1.04,0.94,1.98,0.49,0
107,0.64,1.39,0.59,2.29,0.41,1
108,0.30,0.82,1.25,1.58,0.70,0
109,0.89,1.92,0.31,2.82,0.13,1
110,0.40,0.91,1.15,1.71,0.61,0
`
        },
      ]
    },
    {
      id: 'requirements',
      name: 'requirements.txt',
      type: 'file',
      language: 'plaintext',
      content: `pandas>=1.5.0
numpy>=1.23.0
scikit-learn>=1.2.0
matplotlib>=3.6.0
seaborn>=0.12.0
jupyter>=1.0.0
joblib>=1.2.0
xgboost>=1.7.0
lightgbm>=3.3.0
`
    },
    {
      id: 'readme',
      name: 'README.md',
      type: 'file',
      language: 'markdown',
      content: `# Data Science Contest Sandbox

## 📁 Project Structure
\`\`\`
├── solution.py                   # ⭐ 你的解决方案（实现 predict 函数）
├── notebooks/
│   └── 01_eda.ipynb              # 探索性数据分析
├── scripts/
│   └── evaluate.py               # 本地验证评测脚本
├── data/
│   ├── train.csv                 # 训练集（带标签）
│   └── validation.csv            # 验证集（带标签）
└── requirements.txt
\`\`\`

## 🎯 提交说明

你需要在 \`solution.py\` 中实现以下接口：

\`\`\`python
def fit(train_df: pd.DataFrame) -> None:
    """训练模型（可选）"""
    pass

def predict(test_df: pd.DataFrame) -> np.ndarray:
    """预测函数（必须实现）"""
    # 返回预测结果数组
    return predictions
\`\`\`

评测系统会自动调用你的 \`predict\` 函数：
1. 首先调用 \`fit(train_df)\` 训练模型（如果定义了）
2. 然后调用 \`predict(test_df)\` 获取预测结果
3. 与隐藏的测试集标签对比计算分数

## 📊 Data Description

| File | Samples | Labels | Usage |
|------|---------|--------|-------|
| train.csv | 20 | ✅ Yes | Train your model |
| validation.csv | 10 | ✅ Yes | Validate locally |

> ⚠️ **Note**: 测试集对选手隐藏，评测系统会自动调用你的 predict 函数进行评测。

## 🚀 Quick Start

### 1. 安装依赖
\`\`\`bash
pip install -r requirements.txt
\`\`\`

### 2. 探索数据
打开 \`notebooks/01_eda.ipynb\` 了解数据集。

### 3. 编写解决方案
编辑 \`solution.py\`，实现 \`fit\` 和 \`predict\` 函数。

### 4. 本地验证
\`\`\`bash
# 运行本地评测（模拟系统评测流程）
python3 scripts/evaluate.py

# 或直接运行 solution.py 进行测试
python3 solution.py
\`\`\`

### 5. 提交
提交你的 \`solution.py\` 文件，系统将自动评测。

## 📈 Evaluation Metric
**F1 Score (Weighted)**

\`\`\`
F1 = 2 × (Precision × Recall) / (Precision + Recall)
\`\`\`

## 💡 Tips
1. 先用 EDA 了解数据分布
2. 注意类别不平衡问题
3. 使用交叉验证获得可靠的评估
4. 尝试集成方法（Random Forest, XGBoost, LightGBM）
5. 特征工程可以显著提升分数
`
    }
  ];
}

export function getTerminalCommands(category: ContestCategory): string[] {
  switch (category) {
    case 'algorithm':
      return [
        'bash scripts/test.sh',
        'python3 scripts/test_single.py 1',
        './solution < samples/input_01.txt'
      ];
    case 'heuristic':
      return [
        'python3 tools/run_all.py',
        'python3 tools/judge.py data/input_00.txt output/output_00.txt',
        'python3 tools/visualizer.py data/input_00.txt'
      ];
    case 'data-science':
      return [
        'pip install -r requirements.txt',
        'python3 solution.py',
        'python3 scripts/evaluate.py'
      ];
    default:
      return ['bash scripts/test.sh'];
  }
}

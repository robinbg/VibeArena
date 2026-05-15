import { LanguageConfig } from '../types';

export const languages: LanguageConfig[] = [
  {
    id: 'cpp',
    name: 'C++ 17 (G++)',
    extension: '.cpp',
    monacoLanguage: 'cpp',
    icon: '⚡',
    template: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    
    int n;
    cin >> n;
    
    vector<int> arr(n);
    for (int i = 0; i < n; i++) {
        cin >> arr[i];
    }
    
    // Your solution here
    int result = 0;
    
    cout << result << endl;
    
    return 0;
}
`,
    runCommand: './solution',
    compileCommand: 'g++ -O2 -std=c++17 -o solution solution.cpp'
  },
  {
    id: 'c',
    name: 'C 11 (GCC)',
    extension: '.c',
    monacoLanguage: 'c',
    icon: '🔧',
    template: `#include <stdio.h>
#include <stdlib.h>

int main() {
    int n;
    scanf("%d", &n);
    
    int *arr = (int*)malloc(n * sizeof(int));
    for (int i = 0; i < n; i++) {
        scanf("%d", &arr[i]);
    }
    
    // Your solution here
    int result = 0;
    
    printf("%d\\n", result);
    
    free(arr);
    return 0;
}
`,
    runCommand: './solution',
    compileCommand: 'gcc -O2 -std=c11 -o solution solution.c -lm'
  },
  {
    id: 'python',
    name: 'Python 3.11',
    extension: '.py',
    monacoLanguage: 'python',
    icon: '🐍',
    template: `# Solution for the problem
import sys
input = sys.stdin.readline

def solve():
    # Read input
    n = int(input())
    arr = list(map(int, input().split()))
    
    # Your solution here
    result = 0
    
    # Output
    print(result)

if __name__ == "__main__":
    solve()
`,
    runCommand: 'python3 solution.py'
  },
  {
    id: 'pypy',
    name: 'PyPy 3.10',
    extension: '.py',
    monacoLanguage: 'python',
    icon: '🚀',
    template: `# Solution for the problem (PyPy for faster execution)
import sys
input = sys.stdin.readline

def solve():
    # Read input
    n = int(input())
    arr = list(map(int, input().split()))
    
    # Your solution here
    result = 0
    
    # Output
    print(result)

if __name__ == "__main__":
    solve()
`,
    runCommand: 'pypy3 solution.py'
  },
  {
    id: 'java',
    name: 'Java 17',
    extension: '.java',
    monacoLanguage: 'java',
    icon: '☕',
    template: `import java.util.*;
import java.io.*;

public class Solution {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        
        int n = sc.nextInt();
        int[] arr = new int[n];
        for (int i = 0; i < n; i++) {
            arr[i] = sc.nextInt();
        }
        
        // Your solution here
        int result = 0;
        
        System.out.println(result);
    }
}
`,
    runCommand: 'java Solution',
    compileCommand: 'javac Solution.java'
  },
  {
    id: 'javascript',
    name: 'JavaScript (Node.js)',
    extension: '.js',
    monacoLanguage: 'javascript',
    icon: '📜',
    template: `const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const lines = [];

rl.on('line', (line) => {
    lines.push(line);
});

rl.on('close', () => {
    const n = parseInt(lines[0]);
    const arr = lines[1].split(' ').map(Number);
    
    // Your solution here
    let result = 0;
    
    console.log(result);
});
`,
    runCommand: 'node solution.js'
  },
  {
    id: 'typescript',
    name: 'TypeScript',
    extension: '.ts',
    monacoLanguage: 'typescript',
    icon: '💠',
    template: `import * as readline from 'readline';

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const lines: string[] = [];

rl.on('line', (line: string) => {
    lines.push(line);
});

rl.on('close', () => {
    const n: number = parseInt(lines[0]);
    const arr: number[] = lines[1].split(' ').map(Number);
    
    // Your solution here
    let result: number = 0;
    
    console.log(result);
});
`,
    runCommand: 'ts-node solution.ts'
  },
  {
    id: 'rust',
    name: 'Rust',
    extension: '.rs',
    monacoLanguage: 'rust',
    icon: '🦀',
    template: `use std::io::{self, BufRead};

fn main() {
    let stdin = io::stdin();
    let mut lines = stdin.lock().lines();
    
    let n: usize = lines.next().unwrap().unwrap().parse().unwrap();
    let arr: Vec<i64> = lines.next().unwrap().unwrap()
        .split_whitespace()
        .map(|x| x.parse().unwrap())
        .collect();
    
    // Your solution here
    let result: i64 = 0;
    
    println!("{}", result);
}
`,
    runCommand: './solution',
    compileCommand: 'rustc -O solution.rs'
  },
  {
    id: 'go',
    name: 'Go',
    extension: '.go',
    monacoLanguage: 'go',
    icon: '🐹',
    template: `package main

import (
    "bufio"
    "fmt"
    "os"
)

func main() {
    reader := bufio.NewReader(os.Stdin)
    
    var n int
    fmt.Fscan(reader, &n)
    
    arr := make([]int, n)
    for i := 0; i < n; i++ {
        fmt.Fscan(reader, &arr[i])
    }
    
    // Your solution here
    result := 0
    
    fmt.Println(result)
}
`,
    runCommand: 'go run solution.go'
  },
  {
    id: 'pascal',
    name: 'Pascal (FPC)',
    extension: '.pas',
    monacoLanguage: 'pascal',
    icon: '🅿️',
    template: `program Solution;
{$mode objfpc}{$H+}
var
  n, i, result: longint;
  arr: array of longint;
begin
  readln(n);
  setlength(arr, n);
  for i := 0 to n - 1 do
    read(arr[i]);

  result := 0;

  writeln(result);
end.
`,
    runCommand: './solution',
    compileCommand: 'fpc -O2 -osolution solution.pas'
  },
  {
    id: 'moonbit',
    name: 'MoonBit',
    extension: '.mbt',
    monacoLanguage: 'plaintext',
    icon: '🌙',
    // The backend judge wraps this into a minimal moon module
    // (moon.mod.json + main/moon.pkg.json) before invoking moon build.
    template: `fn main {
  println("Hello, VibeArena from MoonBit!")
  // TODO: read stdin and print your answer.
  // The MoonBit stdlib for stdin / parsing changes between versions; consult
  // the in-image \`moon\` toolchain. The judge calls:
  //   moon build --target native
  //   moon run   --target native main
}
`,
    runCommand: 'moon run --target native main',
    compileCommand: 'moon build --target native'
  },
  {
    id: 'cangjie',
    name: 'Cangjie',
    extension: '.cj',
    monacoLanguage: 'plaintext',
    icon: '🪶',
    // Cangjie requires the host to have built the sandbox image with
    // INCLUDE_CANGJIE=1 and the SDK tarball staged.
    template: `from std import console.*

main(): Int64 {
    Console.stdOut.writeln("Hello, VibeArena from Cangjie!")
    return 0
}
`,
    runCommand: './solution',
    compileCommand: 'cjc solution.cj -o solution'
  }
];

export function getLanguageById(id: string): LanguageConfig | undefined {
  return languages.find(l => l.id === id);
}

export function getLanguageByExtension(ext: string): LanguageConfig | undefined {
  return languages.find(l => l.extension === ext);
}

// Languages for algorithm and heuristic contests
const algorithmLanguageIds = [
  'cpp', 'c', 'python', 'pypy', 'java', 'javascript', 'typescript',
  'go', 'rust', 'pascal', 'moonbit', 'cangjie',
];

// Languages for data science (Python only)
const dataScienceLanguageIds = ['python'];

export function getLanguagesForCategory(category: string): LanguageConfig[] {
  if (category === 'data-science') {
    return languages.filter(l => dataScienceLanguageIds.includes(l.id));
  }
  // Algorithm and Heuristic contests - show competitive programming languages
  return languages.filter(l => algorithmLanguageIds.includes(l.id));
}

export function getDefaultLanguageForCategory(category: string): string {
  if (category === 'data-science') {
    return 'python';
  }
  // Default to C++ for algorithm contests (most common in competitive programming)
  return 'cpp';
}

// src/lib/sharedLoad — createSharedLoad(入口)。説明: README.md
// 1 度で済む読み込み(外のスクリプト・遅い import・変わらない値)を 1 つにまとめる。
// 同時の呼び出しと読めた後は同じ物を返す。失敗は覚えない: 覚えると、一度の通信の途切れの後、再読み込みまで全部の操作が同じ誤りで落ちる

export function createSharedLoad<T>(load: () => Promise<T>): () => Promise<T> {
  let shared: Promise<T> | null = null;
  return () => {
    if (shared) return shared;
    const current = load();
    shared = current;
    // 呼び手より先に付けるので、呼び手が失敗を受けた時にはもう忘れている
    current.catch(() => {
      shared = null;
    });
    return current;
  };
}

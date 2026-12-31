// src/lib/dataMigration/components/exportErrorText.ts

import { AxiosError, isAxiosError } from "axios";
import { err } from "@/lib/errors";

/** 書き出しは応答を Blob で受けるので、失敗の応答の JSON も Blob で届く。中身を読んで、本文が JSON の失敗に作り直す */
async function withJsonBody(error: unknown): Promise<unknown> {
  if (!isAxiosError(error) || !(error.response?.data instanceof Blob)) return error;
  try {
    const data: unknown = JSON.parse(await error.response.data.text());
    return new AxiosError(error.message, error.code, error.config, error.request, { ...error.response, data });
  } catch {
    // JSON でない応答（ホスティングのエラーページなど）は見せる文を持たない
    return error;
  }
}

/** 書き出しの失敗を画面の文にする（サーバーの文、無ければ「エクスポートに失敗しました」） */
export async function exportErrorText(error: unknown): Promise<string> {
  return err(await withJsonBody(error), "エクスポートに失敗しました");
}

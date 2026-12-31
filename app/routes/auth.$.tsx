import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { redirect } from "react-router";
import { authenticate } from "../shopify.server";
import { appPathKeepingEmbeddedParams } from "../utils/embedded-redirect";
import { boundary } from "@shopify/shopify-app-react-router/server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  // 認証完了後、設定画面にリダイレクト
  // shop・host を引き継ぐ（落ちると /auth/login で行き止まり）
  return redirect(appPathKeepingEmbeddedParams("/app/settings", request.url));
};

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

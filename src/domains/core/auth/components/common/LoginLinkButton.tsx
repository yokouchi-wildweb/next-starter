// src/domains/core/auth/components/common/LoginLinkButton.tsx
// 『ログインはこちら』のボタン(行き先 /login)。新規登録の最初の画面の下と、ほかにログインへの道が無い画面
// (リンクの着地・本登録フォーム)の登録済みの案内の下で、同じ見た目・文言・行き先を使う(D187)

import { Button } from "@/components/Button/Button";
import { Link } from "@/components/Navigation/Link";
import { Span } from "@/components/TextBlocks/Span";

export function LoginLinkButton() {
  return (
    <Button variant="outline" asChild className="w-full border-primary text-primary hover:bg-primary hover:text-primary-foreground">
      <Link href="/login">
        ログインはこちら <Span size="xs" weight="inherit" className="ml-1">▶</Span>
      </Link>
    </Button>
  );
}

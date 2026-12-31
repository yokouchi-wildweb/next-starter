"use client";

import { Flex } from "@/components/Layout/Flex";
import { Section } from "@/components/Layout/Section";
import { Link } from "@/components/Navigation/Link";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";

import { cn } from "@/lib/cn";
import { useFooterData } from "../hooks";

export function UserFooter() {
  const {
    enabled,
    visibilityClass,
    snsEnabled,
    socialLinks,
    linksEnabled,
    footerLinks,
    linkSeparator,
    copyrightEnabled,
    copyrightText,
  } = useFooterData();

  const showSns = snsEnabled && socialLinks.length > 0;
  const showLinks = linksEnabled && footerLinks.length > 0;

  // フッターが無効か、描く行が 1 つも無いときは、帯ごと表示しない
  if (!enabled || !(showSns || showLinks || copyrightEnabled)) {
    return null;
  }

  return (
    <Section
      as="footer"
      data-slot="footer"
      className={cn(
        "flex-col items-center justify-center gap-4 bg-footer pl-[calc(var(--spacing)*6_+_var(--app-safe-area-left))] pr-[calc(var(--spacing)*6_+_var(--app-safe-area-right))] py-6 text-footer-foreground shadow-inner",
        visibilityClass
      )}
    >
      {/* SNSリンク */}
      {showSns && (
        <Flex align="center" justify="center" className="gap-4">
          {socialLinks.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={item.label}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              <item.icon className="size-5" />
            </Link>
          ))}
        </Flex>
      )}

      {/* フッターリンク */}
      {showLinks && (
        <Flex wrap="wrap" align="center" justify="center" className="gap-x-2 gap-y-1 text-sm">
          {footerLinks.map((item, index) => (
            <Flex key={item.key} align="center" className="gap-2">
              <Link
                href={item.href}
                className="text-muted-foreground transition-colors hover:text-foreground hover:underline"
              >
                {item.label}
              </Link>
              {index < footerLinks.length - 1 && (
                <Span inline className="text-muted-foreground/50">{linkSeparator}</Span>
              )}
            </Flex>
          ))}
        </Flex>
      )}

      {/* コピーライト */}
      {copyrightEnabled && (
        <Para tone="muted" size="xs" align="center" className="my-0">
          {copyrightText}
        </Para>
      )}
    </Section>
  );
}

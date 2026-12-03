// src/domains/core/auth/components/Registration/RegistrationSteps.tsx
// 本登録の進み具合(表示だけの部品)。段は どの入口も 本人確認 → 本登録フォーム → 完了 の 1 本、見出しと文言は設定 authConfig.signup.texts(step*)。
// 残りの段の数は段の並びと currentStep(0 始まり、既定 1 = 本登録フォーム)から数える

import { Block } from "@/components/Layout/Block";
import { Flex } from "@/components/Layout/Flex";
import { Section } from "@/components/Layout/Section";
import { Para } from "@/components/TextBlocks/Para";
import { Span } from "@/components/TextBlocks/Span";
import { authConfig } from "@/domains/core/auth/config";

type Step = {
  label: string;
};

type RegistrationStepsProps = {
  /** 今の段(0 始まり。既定 1 = 本登録フォーム) */
  currentStep?: number;
};

export function RegistrationSteps({ currentStep = 1 }: RegistrationStepsProps) {
  const { texts } = authConfig.signup;
  const steps: Step[] = [{ label: texts.stepIdentityLabel }, { label: texts.stepFormLabel }, { label: texts.stepDoneLabel }];
  // 今の段から最後の段(完了)までの段の数
  const remainingSteps = Math.max(steps.length - 1 - currentStep, 0);

  return (
    <Section as="nav" aria-label={texts.stepsNavLabel} className="flex flex-col gap-4">
      <Para size="sm" tone="muted" align="center" className="my-0">
        {texts.stepsRemaining.replace("{count}", String(remainingSteps))}
      </Para>
      <ol className="flex items-center justify-center gap-0">
        {steps.map((step, index) => {
          const stepNumber = index + 1;
          const isCompleted = index < currentStep;
          const isCurrent = index === currentStep;

          return (
            <li key={step.label} className="flex items-center">
              {/* ステップ */}
              <Flex direction="column" align="center">
                {/* ナンバーボックス */}
                <Flex
                  align="center"
                  justify="center"
                  className={`
                    h-10 w-10 rounded-lg
                    text-sm font-semibold transition-all duration-300
                    ${
                      isCompleted
                        ? "bg-primary text-primary-foreground"
                        : isCurrent
                          ? "bg-accent text-accent-foreground ring-2 ring-accent ring-offset-2"
                          : "bg-muted text-muted-foreground"
                    }
                  `}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  {isCompleted ? (
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2.5}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  ) : (
                    stepNumber
                  )}
                </Flex>
                {/* ラベル */}
                <Span
                  size="xs"
                  weight="medium"
                  tone={isCompleted || isCurrent ? "default" : "muted"}
                  className="mt-2 whitespace-nowrap"
                >
                  {step.label}
                </Span>
              </Flex>

              {/* コネクターライン */}
              {index < steps.length - 1 && (
                <Block
                  className={`
                    mx-2 mt-[-1.5rem] h-0.5 w-12 sm:w-16
                    transition-colors duration-300
                    ${isCompleted ? "bg-primary" : "bg-muted"}
                  `}
                  aria-hidden="true"
                />
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

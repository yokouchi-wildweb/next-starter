// src/domains/core/user/components/forms/AdminGeneralUserEditForm/index.tsx

"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "@/lib/unsavedGuard";
import { useToast } from "@/lib/toast";
import { AppForm } from "@/lib/formSuite";
import { Button } from "@/components/Button/Button";
import { Flex } from "@/components/Layout/Flex";
import { LoadPendingNotice } from "@/components/Overlays/Loading";
import { ControlledField } from "@/lib/formSuite";
import { ControlledTextInput } from "@/lib/formSuite";
import { ControlledCheckGroupInput } from "@/lib/formSuite";
import { err } from "@/lib/errors";
import { useUpdateUser } from "@/domains/user/hooks/useUpdateUser";
import { useUserTagList } from "@/domains/core/userTag/hooks/useUserTagList";
import { TAG_COLOR_STYLES } from "@/domains/core/userTag/constants/colors";
import type { User } from "@/domains/user/entities";
import {
  RoleProfileFields,
  getProfilesByCategory,
} from "@/domains/core/userProfile/components/common";

import { FormSchema, type FormValues, createDefaultValues } from "./formEntities";

type Props = {
  user: User;
  profileData?: Record<string, unknown>;
  redirectPath?: string;
};

export default function GeneralUserEditForm({
  user,
  profileData,
  redirectPath = "/",
}: Props) {
  const methods = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    mode: "onSubmit",
    shouldUnregister: false,
    defaultValues: createDefaultValues(user, profileData),
  });

  const router = useRouter();
  const { showToast } = useToast();
  const { trigger, isMutating } = useUpdateUser();
  // ユーザータグは常設(門番の規則を持たない、設定 D64・D115)
  const { data: userTags, isLoaded: tagsLoaded, isLoading: tagsLoading, error: tagsError, mutate: reloadTags } = useUserTagList();
  const tagOptions = userTags.map((tag) => ({ value: tag.id, label: tag.name, color: tag.color ?? undefined }));

  const submit = async (values: FormValues) => {
    try {
      await trigger({
        id: user.id,
        data: {
          name: values.name,
          profileData: values.profileData,
          user_tag_ids: values.user_tag_ids,
        },
      });
      showToast("ユーザーを更新しました", "success");
      router.push(redirectPath);
    } catch (error) {
      showToast(err(error, "ユーザー更新に失敗しました"), "error");
      throw error;
    }
  };

  const {
    control,
    formState: { isSubmitting },
  } = methods;

  const loading = isSubmitting || isMutating;

  return (
    <AppForm
      methods={methods}
      onSubmit={submit}
      pending={isMutating}
      fieldSpace="lg"
    >
      {/* タグが本当に無い時だけ欄を出さない。読めるまでは読み込み中か理由を出す */}
      {(!tagsLoaded || tagOptions.length > 0) && (
        <ControlledField
          control={control}
          name="user_tag_ids"
          label="ユーザータグ"
          renderInput={(field) =>
            tagsLoaded ? (
              <ControlledCheckGroupInput field={field} options={tagOptions} displayType="bookmark" colorMap={TAG_COLOR_STYLES} />
            ) : (
              <LoadPendingNotice
                size="sm"
                isLoading={tagsLoading}
                error={tagsError}
                fallbackMessage="ユーザータグを取得できませんでした"
                onReload={() => void reloadTags()}
              />
            )
          }
        />
      )}
      <ControlledField
        control={control}
        name="name"
        label="表示名"
        renderInput={(field) => <ControlledTextInput field={field} />}
      />
      <RoleProfileFields methods={methods} role={user.role} profiles={getProfilesByCategory("user")} />
      <Flex justify="center" className="gap-3">
        <Button type="submit" disabled={loading} variant="default">
          {loading ? "更新中..." : "更新"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push(redirectPath)}>
          キャンセル
        </Button>
      </Flex>
    </AppForm>
  );
}

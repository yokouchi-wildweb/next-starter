// src/domains/core/chatRoom/components/AdminChatRoomList/index.tsx

import type { ChatRoom } from "@/domains/core/chatRoom/entities";
import Header from "./Header";
import Table from "./Table";
import { Section } from "@/components/Layout/Section";
export { default as AdminChatRoomListHeader } from "./Header";
export { default as AdminChatRoomListTable } from "./Table";

export type AdminChatRoomListProps = {
  chatRooms: ChatRoom[];
  page: number;
  perPage: number;
  total: number;
};

export default function AdminChatRoomList({
  chatRooms,
  page,
  perPage,
  total,
}: AdminChatRoomListProps) {
  return (
    <Section>
      <Header page={page} perPage={perPage} total={total} />
      <Table chatRooms={chatRooms} />
    </Section>
  );
}

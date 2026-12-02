import {
  Entity,
  CreateDateColumn,
  PrimaryGeneratedColumn,
  Column,
  Index
} from "typeorm";
import type { TicketEvent } from "../../bus/events.js";

@Index("IDX_outbox_unpublished", ["id"], { where: `"publishedAt" IS NULL` })
@Entity("outbox")
export class OutBox {
  @PrimaryGeneratedColumn("increment", { type: "bigint" })
  id!: string;

  @Column({ type: "uuid", unique: true })
  eventId!: string;

  @Column({ type: "varchar" })
  type!: string;

  @Column({ type: "jsonb" })
  payload!: TicketEvent;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Column({ type: "timestamptz", nullable: true })
  publishedAt!: Date | null;
}

import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  Index,
  Unique,
  CreateDateColumn
} from "typeorm";
import { DEAD_LETTER_REASONS, DeadLetterReason } from "../../domain/enums.js";

@Entity("dead_letters")
@Index("IDX_dead_letters_created_at", ["createdAt"])
@Unique("UQ_dead_letters_event_queue", ["eventId", "queue"])
export class DeadLetter {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column("uuid")
  eventId!: string;

  @Column("varchar")
  type!: string;

  @Column("varchar")
  queue!: string;

  @Column({
    type: "enum",
    enum: [...DEAD_LETTER_REASONS],
    enumName: "dead_letter_reason"
  })
  reason!: DeadLetterReason;

  @Column("int")
  count!: number;

  @Column("jsonb")
  payload!: Record<string, unknown>;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @Column({ type: "timestamptz", nullable: true })
  replayedAt!: Date | null;
}

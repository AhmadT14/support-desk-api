import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  Index,
  CreateDateColumn
} from "typeorm";

@Entity("event_log")
@Index("IDX_event_log_ticket", ["ticketId"])
export class EventLog {
  @PrimaryGeneratedColumn("increment", { type: "bigint" })
  id!: string;

  @Column({ type: "uuid", unique: true })
  eventId!: string;

  @Column("varchar")
  type!: string;

  @Column("uuid")
  ticketId!: string;

  @Column("jsonb")
  payload!: Record<string, unknown>;

  @CreateDateColumn({ type: "timestamptz" })
  occurredAt!: Date;
}

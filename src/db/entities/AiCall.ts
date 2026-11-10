import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  ManyToOne,
  JoinColumn,
  Relation,
  CreateDateColumn
} from "typeorm";
import { Outcome, OUTCOMES } from "../../domain/enums.js";
import { Ticket } from "./Ticket.js";

@Entity("ai_calls")
@Index("IDX_ai_calls_created_at", ["createdAt"])
@Index("IDX_ai_calls_ticket", ["ticketId"])
export class AiCall {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column("uuid")
  ticketId!: string;

  @Column("varchar")
  model!: string;

  @Column("int")
  inputTokens!: number;

  @Column("int")
  outputTokens!: number;

  @Column("int")
  costMicroUsd!: number;

  @Column("int")
  latencyMs!: number;

  @Column({
    type: "enum",
    enum: [...OUTCOMES],
    enumName: "outcome"
  })
  outcome!: Outcome;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "ticketId" })
  ticket!: Relation<Ticket>;
}

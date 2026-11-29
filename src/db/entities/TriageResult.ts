import {
  Entity,
  Column,
  PrimaryColumn,
  Index,
  OneToOne,
  JoinColumn,
  Relation,
  CreateDateColumn
} from "typeorm";
import {
  CATEGORIES,
  Category,
  Language,
  LANGUAGES,
  Method,
  METHODS,
  PRIORITIES,
  Priority,
  Sentiment,
  SENTIMENTS
} from "../../domain/enums.js";
import { Ticket } from "./Ticket.js";
import { SUMMARY_MAX_LENGTH } from "../../domain/constants.js";

@Entity("triage_results")
@Index("IDX_triage_results_created_at", ["createdAt"])
export class TriageResult {
  @PrimaryColumn("uuid")
  ticketId!: string;

  @Column({
    type: "enum",
    enum: [...METHODS],
    enumName: "method"
  })
  method!: Method;

  @Column({
    type: "enum",
    enum: [...CATEGORIES],
    enumName: "category"
  })
  category!: Category;

  @Column({
    type: "enum",
    enum: [...PRIORITIES],
    enumName: "priority"
  })
  priority!: Priority;

  @Column({
    type: "enum",
    enum: [...LANGUAGES],
    enumName: "language"
  })
  language!: Language;

  @Column({
    type: "enum",
    enum: [...SENTIMENTS],
    enumName: "sentiment"
  })
  sentiment!: Sentiment;

  @Column({ type: "varchar", length: SUMMARY_MAX_LENGTH })
  summary!: string;

  @Column("int")
  promptVersion!: number;

  @Column("int")
  latencyMs!: number;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @OneToOne(() => Ticket, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "ticketId" })
  ticket!: Relation<Ticket>;
}

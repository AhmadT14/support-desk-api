import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  ManyToOne,
  JoinColumn,
  Relation,
  CreateDateColumn,
  UpdateDateColumn,
  Check
} from "typeorm";
import {
  CATEGORIES,
  Category,
  PRIORITIES,
  Priority,
  Source,
  SOURCES,
  TICKET_STATUSES,
  TicketStatus
} from "../../domain/enums.js";
import { User } from "./User.js";

@Entity("tickets")
@Index("IDX_tickets_customer_created", ["customerId", "createdAt"])
@Index("IDX_tickets_assignee_created", ["assigneeId", "createdAt"])
@Index("IDX_tickets_status_updated", ["status", "updatedAt"])
@Index("IDX_tickets_created_unpublished", ["createdAt"], {
  where: `"createdEventPublishedAt" IS NULL`
})
@Index("IDX_tickets_sla_due", ["slaDueAt"], {
  where: `"status" IN ('triaged', 'assigned') AND "slaBreachedAt" IS NULL AND "firstAgentReplyAt" IS NULL`
})
@Index("IDX_tickets_waiting_queue", { synchronize: false })
@Index("IDX_tickets_created_id", ["createdAt", "id"])
@Check(
  "CHK_tickets_assignee_matches_status",
  `("status" IN ('new', 'triaged')) = ("assigneeId" IS NULL)`
)
export class Ticket {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column("int")
  customerId!: number;

  @Column({ type: "int", nullable: true })
  assigneeId!: number | null;

  @Column("text")
  subject!: string;

  @Column({
    type: "enum",
    enum: [...TICKET_STATUSES],
    enumName: "ticket_status",
    default: "new"
  })
  status!: TicketStatus;

  @Column({
    type: "enum",
    enum: [...PRIORITIES],
    enumName: "priority",
    nullable: true
  })
  priority!: Priority | null;

  @Column({
    type: "enum",
    enum: [...CATEGORIES],
    enumName: "category",
    nullable: true
  })
  category!: Category | null;

  @Column({
    type: "enum",
    enum: [...SOURCES],
    enumName: "source"
  })
  source!: Source;

  @Column({ type: "varchar", nullable: true, unique: true })
  sourceRef!: string | null;

  @Column({ type: "varchar", nullable: true })
  discordToken!: string | null;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamptz" })
  updatedAt!: Date;

  @Column({ type: "timestamptz", nullable: true })
  createdEventPublishedAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  slaDueAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  firstAgentReplyAt!: Date | null;

  @Column({ type: "timestamptz", nullable: true })
  slaBreachedAt!: Date | null;

  @ManyToOne(() => User, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "customerId" })
  customer!: Relation<User>;

  @ManyToOne(() => User, { nullable: true, onDelete: "RESTRICT" })
  @JoinColumn({ name: "assigneeId" })
  assignee!: Relation<User> | null;
}

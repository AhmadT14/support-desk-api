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
import { Ticket } from "./Ticket.js";
import { User } from "./User.js";

@Entity("ticket_messages")
@Index("IDX_ticket_messages_ticket_created", ["ticketId", "createdAt"])
export class TicketMessage {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column("uuid")
  ticketId!: string;

  @Column("int")
  authorId!: number;

  @Column("text")
  body!: string;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;

  @ManyToOne(() => Ticket, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "ticketId" })
  ticket!: Relation<Ticket>;

  @ManyToOne(() => User, { nullable: false, onDelete: "RESTRICT" })
  @JoinColumn({ name: "authorId" })
  author!: Relation<User>;
}

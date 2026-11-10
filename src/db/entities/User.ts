import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Check
} from "typeorm";
import { Role, ROLES } from "../../domain/enums.js";

@Entity("users")
@Check(
  "CHK_users_staff_credentials",
  `"role" = 'customer' OR ("email" IS NOT NULL AND "passwordHash" IS NOT NULL)`
)
@Check(
  "CHK_users_customer_identity",
  `"role" <> 'customer' OR "email" IS NOT NULL OR "discordUserId" IS NOT NULL`
)
@Check(
  "CHK_users_email_password_pair",
  `("email" IS NULL) = ("passwordHash" IS NULL)`
)
@Check(
  "CHK_users_email_password_not_empty",
  `"email" <> '' AND "passwordHash" <> ''`
)
@Check(
  "CHK_users_max_open_tickets",
  `("role" = 'agent' AND "maxOpenTickets" IS NOT NULL AND "maxOpenTickets" > 0)
    OR ("role" <> 'agent' AND "maxOpenTickets" IS NULL)`
)
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: "varchar", nullable: true, unique: true })
  email!: string | null;

  @Column({ type: "varchar", nullable: true, unique: true })
  discordUserId!: string | null;

  @Column({ type: "varchar", nullable: true })
  passwordHash!: string | null;

  @Column({
    type: "enum",
    enum: [...ROLES],
    enumName: "role"
  })
  role!: Role;

  @Column({ type: "int", nullable: true })
  maxOpenTickets!: number | null;

  @Column({ type: "timestamptz", nullable: true })
  lastAssignedAt!: Date | null;

  @CreateDateColumn({ type: "timestamptz" })
  createdAt!: Date;
}

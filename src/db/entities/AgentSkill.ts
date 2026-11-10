import {
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation
} from "typeorm";
import {
  CATEGORIES,
  type Category,
  LANGUAGES,
  type Language
} from "../../domain/enums.js";
import { User } from "./User.js";

@Entity("agent_skills")
@Index("IDX_agent_skills_category_language", ["category", "language"])
export class AgentSkill {
  @PrimaryColumn({ type: "int" })
  agentId!: number;

  @PrimaryColumn({
    type: "enum",
    enum: [...CATEGORIES],
    enumName: "category"
  })
  category!: Category;

  @PrimaryColumn({
    type: "enum",
    enum: [...LANGUAGES],
    enumName: "language"
  })
  language!: Language;

  @ManyToOne(() => User, { nullable: false, onDelete: "CASCADE" })
  @JoinColumn({ name: "agentId" })
  agent!: Relation<User>;
}

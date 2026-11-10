import { Entity, PrimaryColumn, CreateDateColumn } from "typeorm";
import { Consumer, CONSUMERS } from "../../domain/enums.js";

@Entity("processed_events")
export class ProcessedEvent {
  @PrimaryColumn({ type: "enum", enum: [...CONSUMERS], enumName: "consumer" })
  consumer!: Consumer;

  @PrimaryColumn("uuid")
  eventId!: string;

  @CreateDateColumn({ type: "timestamptz" })
  processedAt!: Date;
}

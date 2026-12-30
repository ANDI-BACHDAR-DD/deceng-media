/** The shape of the views in supabase/migrations/0003_deceng_media_data_api.sql. */
type Table<Row, Insert, Update> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] };

export type ToolName = "COMPRESS_VIDEO" | "TRIM_MERGE" | "AUDIO_STUDIO" | "TRANSCRIBE" | "RECORDER" | "BACKGROUND_REMOVER" | "IMAGE_BATCH";

/** One piece of a transcript, in seconds. */
export type Segment = { start: number; end: number; text: string };

export type Profile = { id: string; email: string | null; full_name: string | null; created_at: string };
export type SavedTranscript = {
  id: string;
  user_id: string;
  title: string;
  language: "id" | "en" | "auto";
  duration_seconds: number;
  segments: Segment[];
  summary: string | null;
  created_at: string;
  updated_at: string;
};
export type ActivityLog = { id: string; user_id: string; tool_name: ToolName; file_count: number; original_bytes: number; output_bytes: number; created_at: string };
export type Totals = { transcripts: number; files: number; saved_bytes: number; local_bytes: number };

export type Database = {
  public: {
    Tables: {
      deceng_media_profiles: Table<Profile, Pick<Profile, "id"> & Partial<Pick<Profile, "email" | "full_name">>, Partial<Pick<Profile, "full_name">>>;
      deceng_media_transcripts: Table<
        SavedTranscript,
        Pick<SavedTranscript, "title" | "segments"> & Partial<Pick<SavedTranscript, "language" | "duration_seconds" | "summary">>,
        Partial<Pick<SavedTranscript, "title" | "segments" | "summary">>
      >;
      deceng_media_logs: Table<ActivityLog, Pick<ActivityLog, "tool_name" | "file_count" | "original_bytes" | "output_bytes">, Record<string, never>>;
    };
    Views: { deceng_media_totals: { Row: Totals; Relationships: [] } };
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type ProfileRow = {
  id: string;
  display_name: string;
  time_zone: string;
  coin_balance: number;
};

export type StreakRow = {
  user_id: string;
  tracking_start_date: string | null;
  current_streak: number;
  longest_streak: number;
  last_evaluated_date: string | null;
};

export type TaskRow = {
  id: string;
  plan_id: string;
  position: number;
  title: string;
  assigned_marks: number;
  earned_marks: number | null;
};

export type DailyPlanRow = {
  id: string;
  user_id: string;
  plan_date: string;
  status: "draft" | "finalized";
  score_status: "pending" | "draft" | "submitted" | "missed";
  total_assigned: number;
  total_earned: number | null;
  finalized_at: string | null;
  scoring_started_at: string | null;
  submitted_at: string | null;
};

export type DailyOutcomeRow = {
  outcome_date: string;
  outcome: "qualified" | "broken" | "missed" | "pending";
  score: number | null;
  reward_coins: number;
  deducted_coins: number;
  streak_before: number;
  streak_after: number;
};

export type CoinTransactionRow = {
  id: string;
  plan_date: string;
  tx_type: "reward" | "correction" | "deduction";
  ref_kind: "reward" | "deduction";
  amount: number;
  note: string | null;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  notif_type:
    | "plan_tomorrow"
    | "score_today"
    | "score_yesterday"
    | "group_invite"
    | "group_member_joined";
  ref_date: string | null;
  group_id: string | null;
  invite_id: string | null;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  resolved_at: string | null;
  created_at: string;
};

export type PreviewScoresResult = {
  plan_date: string;
  total_earned: number;
  current_balance: number;
  new_balance: number;
  coin_delta: number;
  deduction: number;
  current_streak: number;
  new_streak: number;
  longest_streak: number;
  outcome: "qualified" | "broken" | "pending";
};

export type GroupRow = {
  id: string;
  name: string;
  time_zone: string;
  created_by: string | null;
  created_at: string;
};

export type InviteRow = {
  id: string;
  group_id: string;
  group_name: string;
  group_time_zone: string;
  invited_by_name: string;
  created_at: string;
};

export type GroupDayMember = {
  user_id: string;
  display_name: string;
  time_zone: string;
  role: "owner" | "member";
  plan_finalized: boolean;
  status: "submitted" | "pending" | "missed";
  deadline_at: string;
  tasks: {
    id: string;
    title: string;
    assigned_marks: number;
    earned_marks: number | null;
  }[];
};

export type GroupDayLeaderboardEntry = {
  user_id: string;
  display_name: string;
  score: number;
  rank: number;
  is_me: boolean;
};

export type GroupDayResult = {
  group_id: string;
  group_name: string;
  group_time_zone: string;
  date: string;
  unlocked: boolean;
  final: boolean;
  members: GroupDayMember[];
  leaderboard: GroupDayLeaderboardEntry[];
};


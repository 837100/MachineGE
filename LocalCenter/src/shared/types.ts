export interface DatabaseSettings {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface PublicDatabaseSettings {
  host: string;
  port: number;
  database: string;
  user: string;
  hasSavedPassword: boolean;
}

export interface Member {
  id: number;
  memberNumber: string;
  name: string;
  phone: string;
  startsOn: string;
  expiresOn: string;
  remainingDays: number;
  active: boolean;
  scheduled: boolean;
}

export interface MemberInput {
  id?: number;
  memberNumber: string;
  name: string;
  phone: string;
  startsOn: string;
  expiresOn: string;
}

export interface LookupResult {
  found: boolean;
  name?: string;
  remainingDays?: number;
  active?: boolean;
  scheduled?: boolean;
  startsOn?: string;
  alreadyCheckedInToday?: boolean;
}

export interface LocalCenterApi {
  getSettings(): Promise<PublicDatabaseSettings>;
  connect(settings: DatabaseSettings): Promise<void>;
  listMembers(search: string): Promise<Member[]>;
  saveMember(input: MemberInput): Promise<Member>;
  deleteMember(id: number): Promise<void>;
  lookup(memberNumber: string): Promise<LookupResult>;
}

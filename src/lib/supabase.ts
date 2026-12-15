import { createClient } from "@supabase/supabase-js";
import { Itinerary, TripRecord, TravelStyle, BuddyInvitation, UserProfile } from "../types";
import { attachLegacyTripId, ensureLegacyTripIds, getUnmigratedLegacyTrips } from "../utils/legacyTripMigration";

import { isValidSupabaseConfiguration } from "./supabaseConfig";

const supabaseUrl = String((import.meta as any).env.VITE_SUPABASE_URL || "").trim();
const supabaseAnonKey = String((import.meta as any).env.VITE_SUPABASE_ANON_KEY || "").trim();

export const isRealSupabaseConfigured = isValidSupabaseConfiguration(
  supabaseUrl,
  supabaseAnonKey,
  import.meta.env.DEV
);

// Initialize real Supabase client if configured
export const supabase = isRealSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

// Mock / LocalStorage Fallback implementation for a flawless out-of-the-box experience
class LocalMockClient {
  private usersKey = "tripbalancing_mock_users";
  private sessionKey = "tripbalancing_mock_session";
  private tripsKey = "tripbalancing_mock_trips";
  private invitationsKey = "tripbalancing_mock_invitations";

  constructor() {
    // Mock storage is a development-only feature. Never initialize it in production.
    if (!import.meta.env.DEV) return;
    // Initialize default tables in LocalStorage if not present
    if (!localStorage.getItem(this.usersKey)) {
      localStorage.setItem(this.usersKey, JSON.stringify([]));
    }
    if (!localStorage.getItem(this.tripsKey)) {
      localStorage.setItem(this.tripsKey, JSON.stringify([]));
    }
    if (!localStorage.getItem(this.invitationsKey)) {
      localStorage.setItem(this.invitationsKey, JSON.stringify([]));
    }
  }

  getUsers(): any[] {
    return JSON.parse(localStorage.getItem(this.usersKey) || "[]");
  }

  saveUsers(users: any[]) {
    localStorage.setItem(this.usersKey, JSON.stringify(users));
  }

  getTripsLocal(): TripRecord[] {
    return JSON.parse(localStorage.getItem(this.tripsKey) || "[]");
  }

  saveTripsLocal(trips: TripRecord[]) {
    localStorage.setItem(this.tripsKey, JSON.stringify(trips));
  }

  getInvitationsLocal(): any[] {
    return JSON.parse(localStorage.getItem(this.invitationsKey) || "[]");
  }

  saveInvitationsLocal(invitations: any[]) {
    localStorage.setItem(this.invitationsKey, JSON.stringify(invitations));
  }

  // AUTH APIS
  async signUp(email: string, password?: string, fullName?: string, countryCode?: string) {
    const suppliedCountryCode = String(countryCode || "").trim().toUpperCase();
    const normalizedCountryCode = /^[A-Z]{2}$/.test(suppliedCountryCode) ? suppliedCountryCode : null;
    const users = this.getUsers();
    if (users.find(u => u.email === email)) {
      return { data: { user: null }, error: { message: "User already exists with this email." } };
    }

    const newUser = {
      id: Math.random().toString(36).substring(2, 11),
      email,
      fullName: fullName || email.split("@")[0],
      country_code: normalizedCountryCode,
      pricing_region: normalizedCountryCode === 'IN' ? 'IN' : 'INTL',
      createdAt: new Date().toISOString()
    };

    users.push(newUser);
    this.saveUsers(users);

    const session = { user: newUser };
    localStorage.setItem(this.sessionKey, JSON.stringify(session));
    return { data: session, error: null };
  }

  async signIn(email: string, password?: string) {
    const users = this.getUsers();
    let user = users.find(u => u.email === email);

    if (!user) {
      // Auto-create user for testing ease in simulated sandbox
      const result = await this.signUp(email, password, email.split("@")[0]);
      return result;
    }

    const session = { user };
    localStorage.setItem(this.sessionKey, JSON.stringify(session));
    return { data: session, error: null };
  }

  async signOut() {
    localStorage.removeItem(this.sessionKey);
    return { error: null };
  }

  getSession() {
    const sessionStr = localStorage.getItem(this.sessionKey);
    return sessionStr ? JSON.parse(sessionStr) : null;
  }

  // TRIPS CRUD
  async fetchTrips(userId: string): Promise<TripRecord[]> {
    const allTrips = this.getTripsLocal();
    return allTrips.filter(t => t.userId === userId);
  }

  async createTrip(userId: string, destination: string, startDate: string, endDate: string, budgetAmount: string, travelers: number, travelStyle: TravelStyle, itinerary: Itinerary): Promise<TripRecord> {
    const allTrips = this.getTripsLocal();
    const newTrip: TripRecord = {
      id: Math.random().toString(36).substring(2, 11),
      userId,
      createdAt: new Date().toISOString(),
      destination,
      startDate,
      endDate,
      budgetAmount,
      travelers,
      travelStyle,
      itinerary,
      category: itinerary.category,
      revision: 1
    };

    allTrips.unshift(newTrip);
    this.saveTripsLocal(allTrips);
    return newTrip;
  }

  async deleteTrip(tripId: string): Promise<void> {
    const allTrips = this.getTripsLocal();
    const filtered = allTrips.filter(t => t.id !== tripId);
    this.saveTripsLocal(filtered);
  }

  async updateTrip(tripId: string, itinerary: Itinerary, expectedRevision: number): Promise<number> {
    const allTrips = this.getTripsLocal();
    const idx = allTrips.findIndex(t => t.id === tripId);
    if (idx === -1) throw new Error("The trip was not found or you do not have permission to edit it.");
    const currentRevision = Number(allTrips[idx].revision ?? 1);
    if (currentRevision !== expectedRevision) throw new TripRevisionConflictError();
    allTrips[idx].revision = currentRevision + 1;
    if (idx !== -1) {
      allTrips[idx].itinerary = itinerary;
      allTrips[idx].destination = itinerary.destination;
      allTrips[idx].startDate = itinerary.startDate;
      allTrips[idx].endDate = itinerary.endDate;
      allTrips[idx].budgetAmount = itinerary.budgetAmount;
      allTrips[idx].travelers = itinerary.travelers;
      allTrips[idx].travelStyle = itinerary.travelStyle as TravelStyle;
      allTrips[idx].category = itinerary.category;
      this.saveTripsLocal(allTrips);
      return allTrips[idx].revision!;
    }
    throw new Error("The trip could not be updated.");
  }

  async inviteBuddy(tripId: string, senderEmail: string, recipientEmail: string, accessType: "read" | "write"): Promise<BuddyInvitation> {
    const invitations = this.getInvitationsLocal();
    const trips = this.getTripsLocal();
    const trip = trips.find(t => t.id === tripId);
    
    const newInvitation: BuddyInvitation = {
      id: Math.random().toString(36).substring(2, 11),
      tripId,
      senderEmail,
      recipientEmail: recipientEmail.toLowerCase(),
      accessType,
      status: "pending",
      createdAt: new Date().toISOString(),
      tripDetails: trip ? {
        destination: trip.destination,
        startDate: trip.startDate,
        endDate: trip.endDate
      } : undefined,
      fullTrip: trip
    };

    invitations.push(newInvitation);
    this.saveInvitationsLocal(invitations);
    return newInvitation;
  }

  async getInvitationsForUser(email: string): Promise<BuddyInvitation[]> {
    const invitations = this.getInvitationsLocal();
    return invitations.filter(inv => inv.recipientEmail.toLowerCase() === email.toLowerCase());
  }

  async getSentInvitationsForUser(email: string): Promise<BuddyInvitation[]> {
    const invitations = this.getInvitationsLocal();
    return invitations.filter(inv => inv.senderEmail?.toLowerCase() === email.toLowerCase());
  }

  async getInvitationsForTrip(tripId: string): Promise<BuddyInvitation[]> {
    const invitations = this.getInvitationsLocal();
    return invitations.filter(inv => inv.tripId === tripId);
  }

  async updateInvitationStatus(invitationId: string, status: "accepted" | "declined"): Promise<void> {
    const invitations = this.getInvitationsLocal();
    const idx = invitations.findIndex(inv => inv.id === invitationId);
    if (idx !== -1) {
      invitations[idx].status = status;
      this.saveInvitationsLocal(invitations);
    }
  }

  async getSharedTripsForUser(email: string): Promise<TripRecord[]> {
    const invitations = this.getInvitationsLocal();
    const acceptedInvs = invitations.filter(
      inv => inv.recipientEmail.toLowerCase() === email.toLowerCase() && inv.status === "accepted"
    );
    
    const allTrips = this.getTripsLocal();
    const resultTrips: TripRecord[] = [];

    for (const inv of acceptedInvs) {
      const existingTrip = allTrips.find(t => t.id === inv.tripId);
      if (existingTrip) {
        resultTrips.push(existingTrip);
      } else if (inv.fullTrip) {
        resultTrips.push(inv.fullTrip);
      } else if (inv.tripDetails) {
        // Fallback reconstructed trip if trip record was created on another device/account
        resultTrips.push({
          id: inv.tripId,
          userId: inv.senderEmail,
          createdAt: inv.createdAt,
          destination: inv.tripDetails.destination || "Shared Trip",
          startDate: inv.tripDetails.startDate || new Date().toISOString().split("T")[0],
          endDate: inv.tripDetails.endDate || new Date().toISOString().split("T")[0],
          budgetAmount: "$1,000",
          travelers: 2,
          travelStyle: "Adventure",
          itinerary: {
            destination: inv.tripDetails.destination || "Shared Trip",
            startDate: inv.tripDetails.startDate || new Date().toISOString().split("T")[0],
            endDate: inv.tripDetails.endDate || new Date().toISOString().split("T")[0],
            budgetAmount: "$1,000",
            travelers: 2,
            travelStyle: "Adventure",
            days: [
              {
                dayNumber: 1,
                theme: "Arrival & Exploration",
                activities: [
                  {
                    time: "10:00 AM",
                    title: `Explore ${inv.tripDetails.destination || "Shared Destination"}`,
                    description: `Shared itinerary with your travel buddy (${inv.senderEmail}).`
                  }
                ]
              }
            ],
            estimatedBudgetBreakdown: {
              accommodation: "$400",
              food: "$300",
              activities: "$200",
              transport: "$100",
              miscellaneous: "$0",
              total: "$1,000"
            },
            placesToVisit: [
              {
                name: `${inv.tripDetails.destination || "City"} Highlights`,
                description: "Must-visit local landmark.",
                bestTimeToVisit: "Morning",
                entryFee: "Free"
              }
            ],
            localFood: [],
            packingChecklist: ["Passports & ID", "Travel Documents", "Camera & Chargers"],
            transportationSuggestions: [],
            travelTips: ["Stay hydrated and enjoy your journey!"]
          }
        });
      }
    }
    return resultTrips;
  }
}

// Guard every externally invoked mock method. Production must never authenticate or
// persist customer data through browser LocalStorage, even when Supabase is misconfigured.
const localMockInstance = new LocalMockClient();
export const localMock = new Proxy(localMockInstance, {
  get(target, property, receiver) {
    const value = Reflect.get(target, property, receiver);
    if (typeof value !== "function") return value;
    return (...args: unknown[]) => {
      if (!import.meta.env.DEV) {
        throw new Error("Local mock storage is disabled outside development. Configure Supabase to continue.");
      }
      return Reflect.apply(value, target, args);
    };
  }
});

// Local mock data is strictly a development convenience. Production must never
// read or write customer data through browser storage when Supabase is unavailable.
function assertMockMode(): void {
  if (!import.meta.env.DEV) {
    throw new Error("TripBalancing data service is unavailable. Please try again later or contact support.");
  }
}

// Unified API Wrapper that checks for config and delegates appropriately
export class TripRevisionConflictError extends Error {
  constructor() {
    super("Someone else saved a newer version of this trip. Your change was not saved. Reload the latest trip and reapply your change.");
    this.name = "TripRevisionConflictError";
  }
}

export const db = {
  isMock: import.meta.env.DEV && !isRealSupabaseConfigured,
  isConfigured: isRealSupabaseConfigured,

  async signUp(email: string, password?: string, fullName?: string, countryCode?: string) {
    const suppliedCountryCode = String(countryCode || "").trim().toUpperCase();
    const normalizedCountryCode = /^[A-Z]{2}$/.test(suppliedCountryCode) ? suppliedCountryCode : null;
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: password || "temp123456",
        options: {
          data: {
            full_name: fullName,
            country_code: normalizedCountryCode,
          }
        }
      });
      return { data, error };
    } else {
      return localMock.signUp(email, password, fullName, countryCode);
    }
  },

  async signIn(email: string, password?: string) {
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password: password || "temp123456"
      });
      return { data, error };
    } else {
      return localMock.signIn(email, password);
    }
  },

  async signInWithGoogle() {
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
      });
      return { data, error };
    } else {
      // In mock mode, log in as a premium demo Google user
      return localMock.signIn("google-traveler@tripbalancing.com");
    }
  },

  async signOut() {
    if (isRealSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signOut();
      return { error };
    } else {
      return localMock.signOut();
    }
  },

  async getSessionUser() {
    if (isRealSupabaseConfigured && supabase) {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) throw new Error("Unable to verify your sign-in session. Please sign in again.");
      return session?.user || null;
    } else {
      const session = localMock.getSession();
      return session?.user || null;
    }
  },

  async getAccessToken() {
    if (isRealSupabaseConfigured && supabase) {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) throw new Error("Unable to verify your sign-in session. Please sign in again.");
      return session?.access_token || null;
    }
    return null;
  },

  async getUserProfile(userId: string, email?: string): Promise<UserProfile | null> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('user_profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (error) {
          console.warn("Supabase fetch user_profile failed:", error);
          throw new Error("Your account details could not be verified. Please retry.");
        }
        if (!data) return null;

        return {
          id: data.id,
          email: data.email || email,
          plan: data.plan || "free",
          is_premium: data.is_premium || false,
          free_trips_used: data.free_trips_used ?? 0,
          paid_trips_balance: data.paid_trips_balance ?? 0,
          global_packing_checked: data.global_packing_checked || {},
          country_code: data.country_code || null,
          pricing_region: data.pricing_region || null,
          created_at: data.created_at,
          updated_at: data.updated_at
        };
      } catch (err) {
        console.warn("Failed to fetch user_profile from Supabase:", err);
        throw err instanceof Error ? err : new Error("Your account details could not be verified. Please retry.");
      }
    } else {
      assertMockMode();
      const mockProfiles = JSON.parse(localStorage.getItem("tripbalancing_mock_profiles") || "{}");
      return mockProfiles[userId] || null;
    }
  },

  async upsertUserProfile(profile: Partial<UserProfile> & { id: string }): Promise<UserProfile | null> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        // Production entitlement fields (plan/premium/free-trip usage/paid credits) are
        // server-owned. The browser may only persist non-financial preference data.
        const payload: any = { updated_at: new Date().toISOString() };
        if (profile.global_packing_checked !== undefined) payload.global_packing_checked = profile.global_packing_checked;

        if (Object.keys(payload).length === 1) {
          return await this.getUserProfile(profile.id, profile.email);
        }

        const { data, error } = await supabase
          .from('user_profiles')
          .update(payload)
          .eq('id', profile.id)
          .select();

        if (error) {
          console.warn("Supabase upsert user_profile error:", error);
          return null;
        }

        const row = data[0];
        return {
          id: row.id,
          email: row.email,
          plan: row.plan || "free",
          is_premium: row.is_premium || false,
          free_trips_used: row.free_trips_used ?? 0,
          paid_trips_balance: row.paid_trips_balance ?? 0,
          global_packing_checked: row.global_packing_checked || {},
          country_code: row.country_code || null,
          pricing_region: row.pricing_region || null,
          created_at: row.created_at,
          updated_at: row.updated_at
        };
      } catch (err) {
        console.warn("Failed to upsert user_profile in Supabase:", err);
        return null;
      }
    } else {
      assertMockMode();
      const mockProfiles = JSON.parse(localStorage.getItem("tripbalancing_mock_profiles") || "{}");
      const existing = mockProfiles[profile.id] || {
        id: profile.id,
        email: profile.email,
        plan: "free",
        is_premium: false,
        free_trips_used: 0,
        paid_trips_balance: 0,
        global_packing_checked: {}
      };

      const updated: UserProfile = {
        ...existing,
        ...profile,
        plan: profile.plan || existing.plan || "free",
        is_premium: profile.plan ? (profile.plan === "yearly" || profile.plan === "lifetime") : existing.is_premium,
        free_trips_used: profile.free_trips_used ?? existing.free_trips_used,
        paid_trips_balance: profile.paid_trips_balance ?? existing.paid_trips_balance,
        global_packing_checked: profile.global_packing_checked ?? existing.global_packing_checked
      };

      mockProfiles[profile.id] = updated;
      localStorage.setItem("tripbalancing_mock_profiles", JSON.stringify(mockProfiles));
      return updated;
    }
  },

  async syncLocalStorageToSupabase(userId: string, email?: string): Promise<UserProfile | null> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const existing = await this.getUserProfile(userId, email);
        let finalProfile: UserProfile | null = existing;

        if (!existing) {
          // Do not restore plan/credits from browser LocalStorage. Those values are not
          // trustworthy entitlement evidence. STEP5_SECURITY_RLS backfills existing users
          // and the auth.users trigger creates new free profiles.
          console.warn("User profile is not available yet; waiting for secure server-side profile creation.");
          finalProfile = null;
        }

        const migrationFlag = `tripbalancing_migrated_trips_${userId}`;
        if (!localStorage.getItem(migrationFlag)) {
          try {
            const localTripsStr = localStorage.getItem("tripbalancing_mock_trips");
            if (localTripsStr) {
              const localTrips: TripRecord[] = JSON.parse(localTripsStr);
              // Give pre-ID legacy records a durable identity before the first write.
              // Persist the IDs immediately so an interrupted migration can safely retry.
              const normalized = ensureLegacyTripIds(localTrips, () => crypto.randomUUID());
              if (normalized.changed) {
                localStorage.setItem("tripbalancing_mock_trips", JSON.stringify(normalized.trips));
              }
              const userLocalTrips = normalized.trips.filter(t => t.userId === userId);
              if (userLocalTrips.length > 0) {
                const { data: existingTrips, error: existingTripsError } = await supabase
                  .from('trips')
                  .select('id, itinerary')
                  .eq('user_id', userId);
                if (existingTripsError) throw existingTripsError;

                // Destination + start date is not a unique key: travelers may create
                // separate trips to the same place on the same day. Track source IDs
                // inside the JSON itinerary so retries skip only the exact imported trip.
                const pendingTrips = getUnmigratedLegacyTrips(userLocalTrips, existingTrips || []);

                for (const trip of pendingTrips) {
                  const { error: insertError } = await supabase.from('trips').insert([{
                    user_id: userId,
                    destination: trip.destination,
                    start_date: trip.startDate,
                    end_date: trip.endDate,
                    budget_amount: trip.budgetAmount,
                    travelers: trip.travelers,
                    travel_style: trip.travelStyle,
                    itinerary: attachLegacyTripId(trip.itinerary, trip.id)
                  }]);
                  if (insertError) throw insertError;
                }
              }
            }
            // Mark complete only after every owned legacy trip was checked/imported.
            localStorage.setItem(migrationFlag, "true");
          } catch (e) {
            // Leave the flag unset so a transient database failure can be retried.
            console.warn("Local trips migration incomplete; it will be retried:", e);
          }
        }

        return finalProfile;
      } catch (err) {
        console.warn("syncLocalStorageToSupabase error:", err);
        throw err instanceof Error ? err : new Error("Your account details could not be verified. Please retry.");
      }
    } else {
      assertMockMode();
      const oldPlan = (localStorage.getItem(`tripbalancing_plan_${userId}`) || "free") as any;
      const oldFreeUsedStr = localStorage.getItem(`tripbalancing_free_trips_used_${userId}`);
      const oldPaidBalanceStr = localStorage.getItem(`tripbalancing_paid_trips_balance_${userId}`);
      const oldGlobalPackingStr = localStorage.getItem("tripbalancing_global_packing_checked");

      let global_packing_checked = {};
      if (oldGlobalPackingStr) {
        try { global_packing_checked = JSON.parse(oldGlobalPackingStr); } catch (e) {}
      }

      return this.upsertUserProfile({
        id: userId,
        email,
        plan: oldPlan,
        is_premium: oldPlan === "yearly" || oldPlan === "lifetime",
        free_trips_used: oldFreeUsedStr ? parseInt(oldFreeUsedStr, 10) : 0,
        paid_trips_balance: oldPaidBalanceStr ? parseInt(oldPaidBalanceStr, 10) : 0,
        global_packing_checked
      });
    }
  },

  async getTrips(userId: string): Promise<TripRecord[]> {
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn("Supabase load trips error:", error);
        throw new Error("Your trips could not be loaded. Please try again.");
      }
      
      // Map database snake_case fields to camelCase
      return (data || []).map((t: any) => ({
        id: t.id,
        userId: t.user_id,
        createdAt: t.created_at,
        destination: t.destination,
        startDate: t.start_date,
        endDate: t.end_date,
        budgetAmount: t.budget_amount,
        travelers: t.travelers,
        travelStyle: t.travel_style,
        itinerary: t.itinerary,
        category: t.category || t.itinerary?.category,
        revision: Number(t.revision ?? 1)
      }));
    } else {
      return localMock.fetchTrips(userId);
    }
  },

  async saveTrip(
    userId: string,
    destination: string,
    startDate: string,
    endDate: string,
    budgetAmount: string,
    travelers: number,
    travelStyle: TravelStyle,
    itinerary: Itinerary
  ): Promise<TripRecord> {
    if (isRealSupabaseConfigured && supabase) {
      const payload = {
        user_id: userId,
        destination,
        start_date: startDate,
        end_date: endDate,
        budget_amount: budgetAmount,
        travelers,
        travel_style: travelStyle,
        itinerary
      };

      const { data, error } = await supabase
        .from('trips')
        .insert([payload])
        .select();

      if (error) {
        console.warn("Supabase insert trip error:", error);
        throw new Error("Your trip could not be saved. Please try again.");
      }
      const t = data?.[0];
      if (!t) throw new Error("The trip was not saved. Please try again.");
      return {
        id: t.id,
        userId: t.user_id,
        createdAt: t.created_at,
        destination: t.destination,
        startDate: t.start_date,
        endDate: t.end_date,
        budgetAmount: t.budget_amount,
        travelers: t.travelers,
        travelStyle: t.travel_style,
        itinerary: t.itinerary,
        category: t.category || t.itinerary?.category,
        revision: Number(t.revision ?? 1)
      };
    } else {
      return localMock.createTrip(userId, destination, startDate, endDate, budgetAmount, travelers, travelStyle, itinerary);
    }
  },

  async deleteTrip(tripId: string): Promise<void> {
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('trips')
        .delete()
        .eq('id', tripId)
        .select('id');
      if (error) {
        console.warn("Supabase delete trip error:", error);
        throw new Error("The trip could not be deleted. You may not have permission to delete it.");
      }
      if (!data?.length) throw new Error("The trip was not found or you do not have permission to delete it.");
    } else {
      await localMock.deleteTrip(tripId);
    }
  },

  async updateTrip(tripId: string, itinerary: Itinerary, expectedRevision: number): Promise<number> {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw new Error("This trip version is invalid. Reload the trip and try again.");
    }
    if (isRealSupabaseConfigured && supabase) {
      const payload = {
        destination: itinerary.destination,
        start_date: itinerary.startDate,
        end_date: itinerary.endDate,
        budget_amount: itinerary.budgetAmount,
        travelers: itinerary.travelers,
        travel_style: itinerary.travelStyle,
        itinerary,
        revision: expectedRevision + 1
      };

      const { data, error } = await supabase
        .from('trips')
        .update(payload)
        .eq('id', tripId)
        .eq('revision', expectedRevision)
        .select('id, revision');
      if (error) {
        console.warn("Supabase update trip error:", error);
        throw new Error("Your trip changes could not be saved. Please try again.");
      }
      if (data?.length) return Number(data[0].revision);

      // RLS hides trips the caller cannot read. Report a conflict only when the
      // current row is visible and its revision has advanced.
      const { data: current, error: readError } = await supabase
        .from('trips')
        .select('revision')
        .eq('id', tripId)
        .maybeSingle();
      if (readError) {
        console.warn("Supabase trip revision check failed:", readError);
        throw new Error("Your trip could not be verified. Reload it and try again.");
      }
      if (current && Number(current.revision) !== expectedRevision) throw new TripRevisionConflictError();
      throw new Error("The trip was not found or you do not have permission to edit it.");
    } else {
      return await localMock.updateTrip(tripId, itinerary, expectedRevision);
    }
  },

  async getTrip(tripId: string): Promise<TripRecord | null> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('trips')
          .select('*')
          .eq('id', tripId)
          .maybeSingle();

        if (error) {
          console.warn("Supabase load single trip error:", error);
          throw new Error("This trip could not be loaded. Please check your access and try again.");
        }
        if (!data) return null;

        return {
          id: data.id,
          userId: data.user_id,
          createdAt: data.created_at,
          destination: data.destination,
          startDate: data.start_date,
          endDate: data.end_date,
          budgetAmount: data.budget_amount,
          travelers: data.travelers,
          travelStyle: data.travel_style,
          itinerary: data.itinerary,
          category: data.category || data.itinerary?.category,
          revision: Number(data.revision ?? 1)
        };
      } catch (err) {
        console.warn("Failed to load single trip from Supabase:", err);
        throw err instanceof Error ? err : new Error("This trip could not be loaded. Please try again.");
      }
    } else {
      const allTrips = localMock.getTripsLocal();
      return allTrips.find(t => t.id === tripId) || null;
    }
  },

  async inviteBuddy(tripId: string, senderEmail: string, recipientEmail: string, accessType: "read" | "write"): Promise<BuddyInvitation> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const normalizedSenderEmail = senderEmail.trim().toLowerCase();
        const normalizedRecipientEmail = recipientEmail.trim().toLowerCase();
        if (!normalizedSenderEmail || !normalizedRecipientEmail || normalizedSenderEmail === normalizedRecipientEmail) {
          throw new Error("Enter a valid email address different from your own.");
        }
        const payload = {
          trip_id: tripId,
          sender_email: normalizedSenderEmail,
          recipient_email: normalizedRecipientEmail,
          access_type: accessType,
          status: "pending"
        };
        const { data, error } = await supabase
          .from('buddy_invitations')
          .insert([payload])
          .select();
        if (error) throw error;
        const inv = data[0];
        return {
          id: inv.id,
          tripId: inv.trip_id,
          senderEmail: inv.sender_email,
          recipientEmail: inv.recipient_email,
          accessType: inv.access_type,
          status: inv.status,
          createdAt: inv.created_at
        };
      } catch (err) {
        console.warn("Supabase buddy invitation insert error:", err);
        throw err instanceof Error ? err : new Error("The invitation could not be created. Please check your access and try again.");
      }
    } else {
      return localMock.inviteBuddy(tripId, senderEmail, recipientEmail, accessType);
    }
  },

  async getInvitationsForUser(email: string): Promise<BuddyInvitation[]> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const normalizedEmail = email.trim().toLowerCase();
        const { data, error } = await supabase
          .from('buddy_invitations')
          .select('*')
          .eq('recipient_email', normalizedEmail)
          .order('created_at', { ascending: false });
        if (error) throw error;
        return (data || []).map((inv: any) => ({
          id: inv.id,
          tripId: inv.trip_id,
          senderEmail: inv.sender_email,
          recipientEmail: inv.recipient_email,
          accessType: inv.access_type,
          status: inv.status,
          createdAt: inv.created_at
        }));
      } catch (err) {
        console.warn("Supabase received invitations query failed:", err);
        throw err instanceof Error ? err : new Error("Your invitations could not be loaded. Please try again.");
      }
    } else {
      return localMock.getInvitationsForUser(email);
    }
  },

  async getSentInvitationsForUser(email: string): Promise<BuddyInvitation[]> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const normalizedEmail = email.trim().toLowerCase();
        const { data, error } = await supabase
          .from('buddy_invitations')
          .select('*')
          .eq('sender_email', normalizedEmail)
          .order('created_at', { ascending: false });
        if (error) throw error;
        return (data || []).map((inv: any) => ({
          id: inv.id,
          tripId: inv.trip_id,
          senderEmail: inv.sender_email,
          recipientEmail: inv.recipient_email,
          accessType: inv.access_type,
          status: inv.status,
          createdAt: inv.created_at
        }));
      } catch (err) {
        console.warn("Supabase sent invitations query failed:", err);
        throw err instanceof Error ? err : new Error("Your sent invitations could not be loaded. Please try again.");
      }
    }
    return localMock.getSentInvitationsForUser(email);
  },

  async getInvitationsForTrip(tripId: string): Promise<BuddyInvitation[]> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('buddy_invitations')
          .select('*')
          .eq('trip_id', tripId);
        if (error) throw error;
        return (data || []).map((inv: any) => ({
          id: inv.id,
          tripId: inv.trip_id,
          senderEmail: inv.sender_email,
          recipientEmail: inv.recipient_email,
          accessType: inv.access_type,
          status: inv.status,
          createdAt: inv.created_at
        }));
      } catch (err) {
        console.warn("Supabase trip invitations query failed:", err);
        throw err instanceof Error ? err : new Error("Trip invitations could not be loaded. Please try again.");
      }
    } else {
      return localMock.getInvitationsForTrip(tripId);
    }
  },

  async updateInvitationStatus(invitationId: string, status: "accepted" | "declined"): Promise<void> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('buddy_invitations')
          .update({ status })
          .eq('id', invitationId)
          .select('id');
        if (error) throw error;
        if (!data?.length) throw new Error("Invitation not found or you are not its recipient.");
      } catch (err) {
        console.warn("Supabase invitation status update failed:", err);
        throw err instanceof Error ? err : new Error("The invitation response could not be saved. Please try again.");
      }
    } else {
      await localMock.updateInvitationStatus(invitationId, status);
    }
  },

  async getSharedTripsForUser(email: string): Promise<TripRecord[]> {
    if (isRealSupabaseConfigured && supabase) {
      try {
        const { data: invs, error: invError } = await supabase
          .from('buddy_invitations')
          .select('trip_id')
          .eq('recipient_email', email)
          .eq('status', 'accepted');
        if (invError) throw invError;
        
        const acceptedTripIds = (invs || []).map((i: any) => i.trip_id);
        if (acceptedTripIds.length === 0) return [];

        const { data, error } = await supabase
          .from('trips')
          .select('*')
          .in('id', acceptedTripIds);
        if (error) throw error;

        return (data || []).map((t: any) => ({
          id: t.id,
          userId: t.user_id,
          createdAt: t.created_at,
          destination: t.destination,
          startDate: t.start_date,
          endDate: t.end_date,
          budgetAmount: t.budget_amount,
          travelers: t.travelers,
          travelStyle: t.travel_style,
          itinerary: t.itinerary,
          revision: Number(t.revision ?? 1)
        }));
      } catch (err) {
        console.warn("Supabase shared trips query failed:", err);
        throw err instanceof Error ? err : new Error("Shared trips could not be loaded. Please try again.");
      }
    } else {
      return localMock.getSharedTripsForUser(email);
    }
  },

  async resetPasswordForEmail(email: string) {
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`
      });
      return { data, error };
    } else {
      assertMockMode();
      // Development-only mock mode: simulate success instantly.
      return { data: { email }, error: null };
    }
  },

  async updateUserDisplayName(fullName: string) {
    const normalizedName = fullName.trim().replace(/\s+/g, " ");
    if (!normalizedName) throw new Error("Enter your name.");
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.updateUser({ data: { full_name: normalizedName, name: normalizedName } });
      if (error) throw error;
      return data.user;
    }
    assertMockMode();
    const session = localMock.getSession();
    if (!session?.user) throw new Error("Please sign in again.");
    const users = localMock.getUsers();
    const index = users.findIndex((entry: any) => entry.id === session.user.id);
    if (index < 0) throw new Error("Account not found.");
    users[index] = { ...users[index], fullName: normalizedName, user_metadata: { ...(users[index].user_metadata || {}), full_name: normalizedName, name: normalizedName } };
    localMock.saveUsers(users);
    const updatedUser = users[index];
    localStorage.setItem("tripbalancing_mock_session", JSON.stringify({ user: updatedUser }));
    return updatedUser;
  },

  async updateUserPassword(password: string) {
    if (isRealSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.updateUser({
        password: password
      });
      return { data, error };
    } else {
      assertMockMode();
      // Development-only mock mode: update password in local storage if we can trace the user.
      const searchParams = new URLSearchParams(window.location.search);
      const email = searchParams.get("email");
      if (email) {
        const users = localMock.getUsers();
        const userIdx = users.findIndex(u => u.email.toLowerCase() === email.toLowerCase());
        if (userIdx !== -1) {
          users[userIdx].password = password;
          localMock.saveUsers(users);
        }
      }
      return { data: { success: true }, error: null };
    }
  }
};

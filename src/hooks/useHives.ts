import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { beeyieldService, Hive, HiveCreateInput } from '@/services/beeyieldService';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { notifyBeeYieldDataUpdated } from '@/lib/beeyield-data-sync';
export {
    apiaryKeys,
    useApiaries,
    useCreateApiary,
    useUpdateApiary,
    useDeleteApiary,
} from '@/hooks/useApiaries';

export const hiveKeys = {
    all: ['hives'] as const,
    lists: () => [...hiveKeys.all, 'list'] as const,
    list: (apiaryId?: string) => [...hiveKeys.lists(), { apiaryId }] as const,
    telemetry: () => ['telemetry', 'latest'] as const,
};

// Fetch hives with real-time updates
export function useHives(apiaryId?: string) {
    const { user, beeyieldUser } = useAuth();
    const userId = beeyieldUser?.id || user?.id;

    return useQuery({
        queryKey: [...hiveKeys.list(apiaryId), userId],
        queryFn: async () => {
            const data = await beeyieldService.getHives(apiaryId);
            return data;
        },
        enabled: !!userId,
        staleTime: 1000 * 30,
        refetchOnWindowFocus: true,
    });
}

// Separate hook for high-frequency telemetry
export function useTelemetry() {
    const { user, beeyieldUser } = useAuth();
    const userId = beeyieldUser?.id || user?.id;

    return useQuery({
        queryKey: [...hiveKeys.telemetry(), userId],
        queryFn: async () => {
            return await beeyieldService.getTelemetryLatest();
        },
        enabled: !!userId,
        staleTime: 1000 * 10, // Telemetry fresh for 10s
        refetchInterval: 1000 * 30, // Poll every 30s (sync with hives)
    });
}

// Combined hook: Hives + Telemetry
// Merges static hive data with dynamic sensor readings
export function useHivesWithTelemetry(apiaryId?: string) {
    const hivesQuery = useHives(apiaryId);
    const telemetryQuery = useTelemetry();

    const hives = hivesQuery.data || [];
    const readings = telemetryQuery.data || [];

    const enrichedHives = hives.map(hive => {
        // Find reading for this hive
        const reading = readings.find(r => r.hive_id === hive.id);

        if (reading) {
            return {
                ...hive,
                telemetry: reading,
                // Use flat accessors from SensorReading if available
                temp: reading.temperature,
                humidity: reading.humidity,
                weight: reading.weight,
                battery: reading.battery_level
            };
        }

        return hive;
    });

    return {
        hives: enrichedHives,
        readings: readings, // Return raw readings too for mapping
        isLoading: hivesQuery.isLoading || telemetryQuery.isLoading,
        isError: hivesQuery.isError || telemetryQuery.isError,
        refetch: () => { hivesQuery.refetch(); telemetryQuery.refetch(); }
    };
}

// Mutations
export function useCreateHive() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (input: HiveCreateInput) => {
            const { data, error } = await beeyieldService.createHive(input);
            if (error) throw error;
            return data as Hive;
        },
        onSuccess: (created) => {
            queryClient.setQueriesData<Hive[]>(
                { queryKey: hiveKeys.lists() },
                (current = []) => [created, ...current.filter((hive) => hive.id !== created.id)]
            );
            toast.success('Hive deployed successfully');
            notifyBeeYieldDataUpdated('hives');
        },
        onError: () => toast.error('Failed to create hive'),
    });
}

export function useUpdateHive() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({ id, data }: { id: string; data: Partial<HiveCreateInput> }) => {
            const { data: updated, error } = await beeyieldService.updateHive(id, data);
            if (error) throw error;
            return updated as Hive;
        },
        onSuccess: (updated, variables) => {
            queryClient.setQueriesData<Hive[]>(
                { queryKey: hiveKeys.lists() },
                (current = []) =>
                    current.map((hive) =>
                        hive.id === variables.id ? { ...hive, ...updated } : hive
                    )
            );
            toast.success('Hive updated');
            notifyBeeYieldDataUpdated('hives');
        },
        onError: () => toast.error('Failed to update hive'),
    });
}

export function useDeleteHive() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            const { error } = await beeyieldService.deleteHive(id);
            if (error) throw error;
            return id;
        },
        onSuccess: (deletedId) => {
            queryClient.setQueriesData<Hive[]>(
                { queryKey: hiveKeys.lists() },
                (current = []) => current.filter((hive) => hive.id !== deletedId)
            );
            toast.success('Hive deleted');
            notifyBeeYieldDataUpdated('hives');
        },
        onError: () => toast.error('Failed to delete hive'),
    });
}

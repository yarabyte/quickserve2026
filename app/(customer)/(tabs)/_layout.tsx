import { Tabs } from "expo-router";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Bag, Home, Search, User } from "@/components/icons";
import { useCart } from "@/context/CartContext";

function TabLabel({ focused, label }: { focused: boolean; label: string }) {
  return (
    <Text
      numberOfLines={1}
      className={`text-[13px] ${focused ? "font-bold text-brand" : "font-semibold text-ink-hint"}`}
    >
      {label}
    </Text>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { itemCount } = useCart();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          height: 58 + insets.bottom,
          paddingTop: 10,
          paddingBottom: insets.bottom || 10,
          backgroundColor: "#fff",
          borderTopWidth: 1,
          borderTopColor: "#EFE7DC",
        },
        tabBarItemStyle: { paddingVertical: 0 },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          tabBarIcon: ({ focused }) => (
            <Home size={24} color={focused ? "#EE5A24" : "#B0A594"} strokeWidth={1.9} />
          ),
          tabBarLabel: ({ focused }) => <TabLabel focused={focused} label="Accueil" />,
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          tabBarIcon: ({ focused }) => (
            <Search size={24} color={focused ? "#EE5A24" : "#B0A594"} strokeWidth={1.9} />
          ),
          tabBarLabel: ({ focused }) => <TabLabel focused={focused} label="Recherche" />,
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          tabBarIcon: ({ focused }) => (
            <View>
              <Bag size={24} color={focused ? "#EE5A24" : "#B0A594"} strokeWidth={1.9} />
              {itemCount > 0 ? (
                <View className="absolute -right-1.5 -top-1.5 h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1">
                  <Text className="text-[12px] font-bold text-white">{itemCount}</Text>
                </View>
              ) : null}
            </View>
          ),
          tabBarLabel: ({ focused }) => <TabLabel focused={focused} label="Panier" />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          tabBarIcon: ({ focused }) => (
            <User size={24} color={focused ? "#EE5A24" : "#B0A594"} strokeWidth={1.9} />
          ),
          tabBarLabel: ({ focused }) => <TabLabel focused={focused} label="Profil" />,
        }}
      />
    </Tabs>
  );
}

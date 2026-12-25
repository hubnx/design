<Frame name="Recipe card" w={1080} h={1080} flex="col" p={52} gap={28} bg="#FFFBF2">
  <Frame name="Recipe ⇄" w="fill" h="fill" flex="col" gap={28}>
    <Rectangle name="Dish photo?" w="fill" h="fill" rounded={28} bg={linearGradient([['#F5C97B', 0], ['#E08E45', 0.55], ['#A64B2A', 1]], { transform: [[0.65, 0.75, 0], [-0.75, 0.65, 0.5]] })} />
    <Frame name="Recipe details" w="fill" h="hug" flex="col" gap={20}>
      <Frame name="Title block" w="fill" h="hug" flex="col" gap={12}>
        <Text name="Dish name" w="fill" size={60} font="Lora" weight={700} lineHeight="106%" color="#1F291E">Brown-Butter Lemon Pasta</Text>
        <Frame name="Stats" w="fill" h="hug" flex="row" gap={16} items="center">
          <Frame name="Time badge" w="hug" h="hug" flex="row" px={20} py={8} rounded={999} bg="#244A34">
            <Text name="Prep time" size={22} font="DM Sans" weight={700} color="#FFFBF2">20 MIN</Text>
          </Frame>
          <Text name="Servings and cost" w="fill" size={24} font="DM Sans" weight={600} color="#3C4B3B">Serves 4 · £6 total</Text>
        </Frame>
      </Frame>
      <Frame name="Steps ⇄" w="fill" h="hug" flex="row" gap={20} items="stretch">
        <Frame name="Ingredients card" w="fill" h="fill" flex="col" p={24} gap={10} rounded={20} bg="#F4E4BC">
          <Text name="Ingredients label" w="fill" size={18} font="DM Sans" weight={700} letterSpacing={2} color="#244A34">INGREDIENTS</Text>
          <Text name="Ingredients" w="fill" size={23} font="DM Sans" weight={500} lineHeight="135%" color="#1F291E">350 g spaghetti, 60 g butter, 1 unwaxed lemon, 50 g parmesan, cracked pepper</Text>
        </Frame>
        <Frame name="Method card" w="fill" h="fill" flex="col" p={24} gap={10} rounded={20} bg="#FFFFFF" stroke="#E5D9BE" strokeWidth={2}>
          <Text name="Method label" w="fill" size={18} font="DM Sans" weight={700} letterSpacing={2} color="#8C3B1A">METHOD</Text>
          <Text name="Method" w="fill" size={23} font="Lora" weight={500} lineHeight="135%" color="#1F291E">Brown butter until nutty. Toss hot pasta with zest, juice, cheese and pasta water.</Text>
        </Frame>
      </Frame>
      <Text name="Chef note?" w="fill" size={32} font="Caveat" weight={700} color="#8C3B1A">Tip: finish with torn basil just before serving.</Text>
    </Frame>
  </Frame>
  <Frame name="Footer" w="fill" h="hug" flex="row" justify="between" items="center" gap={16}>
    <Text name="Recipe link" w="fill" size={22} font="DM Sans" weight={700} color="#244A34">kitchentable.example/lemon-pasta</Text>
    <Text name="Kitchen tag?" size={22} font="DM Sans" weight={500} color="#3C4B3B">Weeknight Suppers</Text>
  </Frame>
</Frame>

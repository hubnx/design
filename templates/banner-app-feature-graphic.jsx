<Frame name="App feature graphic" w={1024} h={500} flex="col" px={44} py={36} bg="#1E40AF" justify="center">
  <Frame name="Feature ⇄" w="fill" h="fill" flex="row" gap={36} items="center">
    <Frame name="App preview?" w="fill" h="fill" flex="col" p={18} gap={12} rounded={24} bg="#F8FAFC">
      <Rectangle name="Map photo" w="fill" h="fill" rounded={14} fills={[linearGradient([['#BAE6FD', 0], ['#60A5FA', 0.5], ['#1D4ED8', 1]], { transform: [[0.5, 0.5, 0], [-0.5, 0.5, 0.5]] })]} />
      <Frame name="Route bar" w="fill" h="hug" flex="row" justify="between" items="center" px={14} py={10} rounded={10} bg="#EFF6FF">
        <Text name="Route label" size={15} font="Inter" weight={700} color="#1E3A8A">Cedar Trail Loop</Text>
        <Text name="Route distance" size={14} font="Inter" weight={600} color="#1E40AF">4.2 km · Offline</Text>
      </Frame>
    </Frame>
    <Frame name="Details" w="fill" h="fill" flex="col" gap={16} justify="center">
      <Text name="App name" w="fill" size={56} font="Space Grotesk" weight={700} lineHeight="98%" letterSpacing="-2%" color="#FFFFFF">Stepwise Maps</Text>
      <Text name="Value prop" w="fill" size={24} font="Inter" weight={600} lineHeight="130%" color="#DBEAFE">Offline trail &amp; transit maps</Text>
      <Text name="Tagline?" w="fill" size={18} font="Inter" weight={400} lineHeight="145%" color="#DBEAFE">Download regional packs once and navigate canyons, subways and back roads without signal.</Text>
      <Frame name="Availability ⇄" w="fill" h="hug" flex="row" gap={12} items="center">
        <Frame name="Price badge" w="hug" h="hug" px={14} py={8} rounded={999} bg="#FACC15">
          <Text name="Price" size={15} font="Inter" weight={700} color="#0F172A">Free · No account</Text>
        </Frame>
        <Text name="Platforms" w="fill" size={15} font="Inter" weight={600} color="#FFFFFF">iOS &amp; Android · stepwisemaps.example</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>

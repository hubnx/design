<Frame name="New arrival" w={1080} h={1080} flex="col" p={48} gap={24} bg="#EEF2F6">
  <Frame name="Showcase ⇄" w="fill" h="fill" flex="row" gap={36}>
    <Rectangle name="Arrival photo?" w="fill" h="fill" rounded={28} bg={linearGradient([['#DCE6F5', 0], ['#9CB4D8', 0.55], ['#5E7FA8', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })} />
    <Frame name="Details" w="fill" h="fill" flex="col" justify="between" gap={28}>
      <Frame name="Header" w="fill" h="hug" flex="col" gap={16}>
        <Text name="Shop name" w="fill" size={24} font="Inter" weight={700} letterSpacing="8%" color="#1D4ED8">MARROW &amp; LOOM</Text>
        <Text name="Product name" w="fill" size={82} font="Space Grotesk" weight={700} lineHeight="100%" letterSpacing="-3%" color="#132238">Merino Overshirt</Text>
        <Rectangle name="Accent rule?" w={72} h={4} rounded={2} bg="#1D4ED8" />
        <Text name="Price" w="fill" size={34} font="Space Grotesk" weight={600} color="#132238">From $148 · Sizes XS–XL</Text>
      </Frame>
      <Frame name="Launch section" w="fill" h="hug" flex="col" gap={20}>
        <Frame name="Launch details" w="fill" h="hug" flex="col" p={30} gap={12} rounded={22} bg="#132238">
          <Text name="Launch date" w="fill" size={28} font="Space Grotesk" weight={700} lineHeight="115%" color="#FFFFFF">Arrives Friday, Oct 15 · 10 am</Text>
          <Rectangle name="Divider?" w="fill" h={2} bg="#2C4468" />
          <Text name="Store address" w="fill" size={22} font="Inter" weight={500} lineHeight="135%" color="#C7DBF8">412 Fennel Ave, Portland</Text>
          <Text name="Store website" w="fill" size={22} font="Inter" weight={700} color="#FFFFFF">marrowloom.example</Text>
        </Frame>
        <Text name="Fabric note?" w="fill" size={23} font="Inter" weight={400} lineHeight="135%" color="#334155">100% Australian merino wool, woven in small autumn batches.</Text>
      </Frame>
    </Frame>
  </Frame>
</Frame>

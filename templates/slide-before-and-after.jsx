<Frame name="Before and after slide" w={1920} h={1080} flex="col" px={112} py={68} gap={36} bg="#171923">
  <Frame name="Kitchen trial" w="fill" h="hug" flex="col" gap={12}>
    <Text name="Measure" w="fill" size={112} font="Bebas Neue" lineHeight="108%" color="#FFFCF4">Average wait for a lunch order</Text>
    <Text name="Trial" w="fill" size={40} font="Inter" color="#D3D5E3">Dock Street Deli, Bristol · We opened a separate pickup window in April.</Text>
  </Frame>
  <Frame name="Old queue" w="fill" h="fill" flex="col" gap={18}>
    <Frame name="March" w="fill" h="hug" flex="row" gap={20} items="center">
      <Text name="Before period" w="fill" size={48} font="Inter" weight={600} color="#FFFCF4">Before · March 2027</Text>
      <Text name="Before wait" w="fill" textAlign="right" size={96} font="Bebas Neue" lineHeight="110%" color="#FFA38C">24 min</Text>
    </Frame>
    <Frame name="Before bar?" w="fill" h="fill" minH={16} flex="row" gap={12}>
      <Rectangle name="First six minutes" w="fill" h="fill" rounded={10} bg="#FFA38C" />
      <Rectangle name="Second six minutes" w="fill" h="fill" rounded={10} bg="#FFA38C" />
      <Rectangle name="Third six minutes" w="fill" h="fill" rounded={10} bg="#FFA38C" />
      <Rectangle name="Last six minutes" w="fill" h="fill" rounded={10} bg="#FFA38C" />
    </Frame>
  </Frame>
  <Frame name="Pickup window" w="fill" h="fill" flex="col" gap={18}>
    <Frame name="May" w="fill" h="hug" flex="row" gap={20} items="center">
      <Text name="After period" w="fill" size={48} font="Inter" weight={600} color="#FFFCF4">After · May 2027</Text>
      <Text name="After wait" w="fill" textAlign="right" size={96} font="Bebas Neue" lineHeight="110%" color="#63E6ED">6 min</Text>
    </Frame>
    <Frame name="After bar?" w="fill" h="fill" minH={16} flex="row" gap={12}>
      <Rectangle name="Six minutes" w="fill" h="fill" rounded={10} bg="#63E6ED" />
      <Rectangle name="First saving" w="fill" h="fill" rounded={10} bg="#393E50" />
      <Rectangle name="Second saving" w="fill" h="fill" rounded={10} bg="#393E50" />
      <Rectangle name="Third saving" w="fill" h="fill" rounded={10} bg="#393E50" />
    </Frame>
  </Frame>
</Frame>

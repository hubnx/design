<Frame name="Motivational quote poster" w={1056} h={1632} flex="col" p={72} gap={36} bg="#162B5C">
  <Frame name="Top bar?" w="fill" h="hug" flex="row" justify="between" items="center">
    <Text name="Series" size={20} font="Inter" weight={700} letterSpacing="14%" color="#F5C451">DAILY PRACTICE</Text>
    <Text name="Edition" size={20} font="Inter" weight={600} letterSpacing="12%" color="#DBEAFE">PRINT NO. 04</Text>
  </Frame>
  <Frame name="Poster body ⇄" w="fill" h="fill" flex="col" items="center" justify="center" gap={48}>
    <Ellipse name="Sun artwork?" w={340} h={340} fills={[linearGradient([['#F5C451', 0], ['#E07A5F', 0.55], ['#26468C', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
    <Frame name="Quote block" w="fill" h="hug" flex="col" items="center" justify="center" gap={28}>
      <Text name="Quotation" w="fill" textAlign="center" size={88} font="Lora" weight={600} lineHeight="118%" color="#FDF8EE">“Start before you feel ready. Every craft begins as a rough first draft.”</Text>
      <Frame name="Byline" w="fill" h="hug" flex="col" items="center" gap={8}>
        <Text name="Author" w="fill" textAlign="center" size={32} font="Inter" weight={700} color="#F5C451">— Clara Ortiz</Text>
        <Text name="Source?" w="fill" textAlign="center" size={22} font="Inter" weight={500} color="#DBEAFE">Workshop Notes, 2024</Text>
      </Frame>
    </Frame>
  </Frame>
  <Rectangle name="Footer rule?" w="fill" h={2} bg="#F5C451" />
  <Frame name="Footer?" w="fill" h="hug" flex="row" justify="between" items="center">
    <Text name="Motto" size={20} font="Inter" weight={600} letterSpacing="12%" color="#DBEAFE">MAKE SOMETHING TODAY</Text>
    <Text name="Format" size={20} font="Inter" weight={600} letterSpacing="10%" color="#F5C451">STUDIO EDITION</Text>
  </Frame>
</Frame>
